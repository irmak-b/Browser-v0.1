package dev.browsercore.mobile;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class Bookmarks extends SQLiteOpenHelper {
    private static final int LIMIT = 500;
    private static final ExecutorService DISK = Executors.newSingleThreadExecutor();
    private static Bookmarks instance;

    record Entry(long id, String title, String url) {}

    static synchronized Bookmarks get(Context context) {
        if (instance == null) instance = new Bookmarks(context.getApplicationContext());
        return instance;
    }

    private Bookmarks(Context context) {
        super(context, "bookmarks.db", null, 1);
    }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE bookmarks (_id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, url TEXT NOT NULL)");
    }

    @Override public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        throw new IllegalStateException("Unsupported bookmark schema");
    }

    CompletableFuture<List<Entry>> list() {
        return CompletableFuture.supplyAsync(() -> {
            List<Entry> entries = new ArrayList<>();
            try (Cursor cursor = getReadableDatabase().query("bookmarks", new String[] {"_id", "title", "url"},
                    null, null, null, null, "_id DESC", Integer.toString(LIMIT))) {
                while (cursor.moveToNext()) {
                    String url = UrlPolicy.site(cursor.getString(2));
                    if (url != null) entries.add(new Entry(cursor.getLong(0), cursor.getString(1), url));
                }
            }
            return entries;
        }, DISK);
    }

    CompletableFuture<Void> save(long id, String draftTitle, String draftUrl) {
        String url = UrlPolicy.site(draftUrl);
        String title = cleanTitle(draftTitle);
        if (url == null || title.isEmpty()) {
            CompletableFuture<Void> invalid = new CompletableFuture<>();
            invalid.completeExceptionally(new IllegalArgumentException("Başlık ve geçerli HTTP(S) adresi gerekli."));
            return invalid;
        }
        return CompletableFuture.runAsync(() -> {
            SQLiteDatabase db = getWritableDatabase();
            ContentValues values = new ContentValues();
            values.put("title", title);
            values.put("url", url);
            if (id > 0) {
                if (db.update("bookmarks", values, "_id = ?", new String[] {Long.toString(id)}) != 1) {
                    throw new IllegalStateException("Bookmark no longer present");
                }
                return;
            }
            try (Cursor count = db.rawQuery("SELECT count(*) FROM bookmarks", null)) {
                if (count.moveToFirst() && count.getInt(0) >= LIMIT) {
                    throw new IllegalArgumentException("500 yer imi sınırına ulaşıldı.");
                }
            }
            db.insertOrThrow("bookmarks", null, values);
        }, DISK);
    }

    CompletableFuture<Void> remove(long id) {
        return CompletableFuture.runAsync(() -> {
            if (getWritableDatabase().delete("bookmarks", "_id = ?", new String[] {Long.toString(id)}) != 1) {
                throw new IllegalStateException("Bookmark no longer present");
            }
        }, DISK);
    }

    static String cleanTitle(String value) {
        StringBuilder result = new StringBuilder();
        value.codePoints().filter(c -> !Character.isISOControl(c) && Character.getType(c) != Character.FORMAT)
                .limit(250).forEach(result::appendCodePoint);
        return result.toString().trim();
    }
}
