package dev.browsercore.mobile;

import android.content.Context;
import android.net.Uri;
import android.webkit.URLUtil;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

final class DownloadQueue implements AutoCloseable {
    private static final long MAX_SIZE = 256L * 1024L * 1024L;
    private static final long MAX_DURATION_NANOS = 600_000_000_000L;
    private static final int MAX_RECORDS = 20;

    enum State { FETCHING, READY, SAVING, SAVED, CANCELLED, FETCH_FAILED, SAVE_FAILED }

    record Offer(String address, String filename, String mimeType, long size) {}

    static final class Task {
        final Offer offer;
        volatile State state = State.FETCHING;
        volatile long bytes;
        volatile boolean cancelled;
        private File staged;

        Task(Offer offer) { this.offer = offer; }
    }

    private final Context context;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final List<Task> tasks = new ArrayList<>();
    private volatile boolean disposed;

    DownloadQueue(Context context) {
        this.context = context.getApplicationContext();
        io.execute(() -> {
            File[] staged = this.context.getCacheDir().listFiles((directory, name) ->
                    name.startsWith("browsercore-fetch-") && name.endsWith(".part"));
            if (staged == null) return;
            long cutoff = System.currentTimeMillis() - TimeUnit.HOURS.toMillis(2);
            for (File file : staged) if (file.lastModified() < cutoff) file.delete();
        });
    }

    static Offer offer(String rawUrl, String disposition, String mimeType, long size) {
        String url = UrlPolicy.site(rawUrl);
        if (url == null || size <= 0 || size > MAX_SIZE) return null;
        String guess = URLUtil.guessFileName(url, disposition, mimeType);
        StringBuilder safe = new StringBuilder();
        guess.codePoints().filter(c -> !Character.isISOControl(c) && Character.getType(c) != Character.FORMAT
                && c != '/' && c != '\\' && c != ':').limit(120).forEach(safe::appendCodePoint);
        String title = safe.toString().trim();
        if (title.isEmpty() || title.equals(".") || title.equals("..")) title = "dosya";
        String mime = mimeType != null && mimeType.matches("[a-zA-Z0-9.+-]+/[a-zA-Z0-9.+-]+")
                ? mimeType : "application/octet-stream";
        return new Offer(url, title, mime, size);
    }

    List<Task> list() { return new ArrayList<>(tasks); }

    boolean enqueue(Offer offer, Runnable changed) {
        if (disposed || tasks.stream().anyMatch(t -> t.state == State.FETCHING || t.state == State.READY
                || t.state == State.SAVING)) return false;
        Task task = new Task(offer);
        tasks.add(0, task);
        if (tasks.size() > MAX_RECORDS) tasks.remove(tasks.size() - 1);
        io.execute(() -> fetch(task, changed));
        return true;
    }

    void cancel(Task task) {
        task.cancelled = true;
        if (task.state == State.READY) {
            task.state = State.CANCELLED;
            io.execute(() -> clean(task));
        }
    }

    boolean save(Task task, Uri destination, Runnable changed) {
        if (disposed || task.state != State.READY || destination == null
                || !"content".equals(destination.getScheme())) return false;
        task.state = State.SAVING;
        io.execute(() -> {
            try (InputStream in = new FileInputStream(task.staged);
                    OutputStream out = context.getContentResolver().openOutputStream(destination, "w")) {
                if (out == null) throw new IOException("Cannot open destination");
                byte[] bytes = new byte[32768];
                int length;
                while ((length = in.read(bytes)) != -1) {
                    if (task.cancelled || disposed) throw new IOException("Cancelled");
                    out.write(bytes, 0, length);
                }
                out.flush();
            } catch (IOException | RuntimeException failure) {
                task.state = task.cancelled ? State.CANCELLED : State.SAVE_FAILED;
                clean(task);
                changed.run();
                return;
            }
            task.state = State.SAVED;
            clean(task);
            changed.run();
        });
        return true;
    }

    private void fetch(Task task, Runnable changed) {
        HttpURLConnection connection = null;
        try {
            task.staged = File.createTempFile("browsercore-fetch-", ".part", context.getCacheDir());
            long deadline = System.nanoTime() + MAX_DURATION_NANOS;
            connection = (HttpURLConnection) URI.create(task.offer.address()).toURL().openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(15_000);
            connection.setReadTimeout(15_000);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept-Encoding", "identity");
            if (connection.getResponseCode() != 200 || connection.getContentLengthLong() != task.offer.size()) {
                throw new IOException("Unexpected response or size");
            }
            try (InputStream in = connection.getInputStream();
                    OutputStream out = new FileOutputStream(task.staged)) {
                byte[] data = new byte[32768];
                int length;
                long count = 0;
                while ((length = in.read(data)) != -1) {
                    if (task.cancelled || disposed || System.nanoTime() - deadline >= 0) {
                        throw new IOException("Cancelled or timed out");
                    }
                    count += length;
                    if (count > task.offer.size()) throw new IOException("Exceeded advertised size");
                    out.write(data, 0, length);
                    task.bytes = count;
                }
                if (count != task.offer.size() || task.cancelled || disposed) throw new IOException("Incomplete response");
            }
            task.state = State.READY;
        } catch (IOException | RuntimeException failure) {
            task.state = task.cancelled || disposed ? State.CANCELLED : State.FETCH_FAILED;
        } finally {
            if (connection != null) connection.disconnect();
            if (task.state != State.READY) clean(task);
        }
        changed.run();
    }

    private static void clean(Task task) {
        if (task.staged != null) {
            task.staged.delete();
            task.staged = null;
        }
    }

    @Override public void close() {
        disposed = true;
        for (Task task : tasks) {
            task.cancelled = true;
            io.execute(() -> clean(task));
        }
        io.shutdown();
    }

}
