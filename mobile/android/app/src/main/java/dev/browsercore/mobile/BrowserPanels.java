package dev.browsercore.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.text.InputFilter;
import android.text.InputType;
import android.text.format.Formatter;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.webkit.WebView;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.ToggleButton;

import java.text.DateFormat;
import java.util.List;

final class BrowserPanels {
    private static final int SAVE_DOWNLOAD = 81;
    private final BrowserActivity owner;
    private final BrowserScreen screen;
    private final Bookmarks bookmarks;
    private final DownloadQueue transfers;
    private final Handler ui = new Handler(Looper.getMainLooper());

    private AlertDialog downloadPrompt;
    private AlertDialog downloadPanel;
    private LinearLayout downloadRows;
    private DownloadQueue.Task destinationTask;
    private final Runnable refreshDownloads = this::updateDownloads;

    BrowserPanels(BrowserActivity owner) {
        this.owner = owner;
        screen = owner.screen();
        bookmarks = Bookmarks.get(owner);
        transfers = new DownloadQueue(owner);
    }

    void tabs() {
        LinearLayout column = panel();
        AlertDialog dialog = sheet("Sekmeler", column);
        for (BrowserActivity.Tab tab : owner.tabs()) {
            LinearLayout row = screen.row();
            String caption = tab.title.isEmpty() ? tab.url : tab.title;
            if (caption == null) caption = "Yeni sekme";
            if (tab == owner.current()) caption = "✓ " + caption;
            row.addView(screen.action(caption, () -> {
                dialog.dismiss();
                owner.select(tab);
            }), new LinearLayout.LayoutParams(0, -2, 1f));
            row.addView(screen.control("×", "Sekmeyi kapat", () -> {
                dialog.dismiss();
                owner.closeTab(tab);
                tabs();
            }), screen.hit());
            column.addView(row, screen.gap(-1, -2, 4));
        }
        add(column, "Yeni sekme", () -> {
            dialog.dismiss();
            owner.openTab(null, false);
        });
        add(column, "Son kapatılan sekmeyi aç", () -> {
            dialog.dismiss();
            owner.reopenTab();
        });
        dialog.show();
    }

    void menu() {
        BrowserActivity.Tab tab = owner.current();
        CharSequence[] options = {
                "Ayarlar", "Geçmiş", "Yer imleri", "İndirmeler", "Parolalar", "Eklentiler", "Veritabanını gör",
                "Bu sayfayı yer imine ekle", "Sayfada bul", "Metin boyutu",
                tab.muted ? "Sayfa medyasının sesini aç" : "Sayfa medyasının sesini kapat",
                "Önbelleği atlayarak yenile", "Son kapatılan sekmeyi aç"
        };
        new AlertDialog.Builder(owner).setTitle("Tarayıcı").setItems(options, (dialog, index) -> {
            switch (index) {
                case 0 -> settings();
                case 1 -> history();
                case 2 -> bookmarks();
                case 3 -> downloads();
                case 4 -> passwords();
                case 5 -> extensions();
                case 6 -> database();
                case 7 -> editBookmark(null);
                case 8 -> owner.openFind();
                case 9 -> zoom();
                case 10 -> owner.setMuted();
                case 11 -> owner.reload(true);
                case 12 -> owner.reopenTab();
                default -> { }
            }
        }).setNegativeButton("Kapat", null).show();
    }

    private void settings() {
        BrowserActivity.Tab tab = owner.current();
        LinearLayout column = panel();
        AlertDialog dialog = sheet("Ayarlar", column);
        add(column, "Reklam filtresi ve site bilgisi", () -> {
            dialog.dismiss();
            site(tab);
        });
        if (tab.web != null || tab.keepAwake) {
            add(column, tab.keepAwake ? "Sekmenin uyutma istisnasını kaldır" : "Sekmeyi bellekte tut", () -> {
                owner.setKeepAwake(tab);
                dialog.dismiss();
                settings();
            });
        }
        add(column, "Tema", () -> {
            dialog.dismiss();
            theme();
        });
        add(column, "Uygulama bilgisi", () -> {
            dialog.dismiss();
            about();
        });
        dialog.show();
    }

    private void passwords() {
        LinearLayout column = panel();
        message(column, "Parola kasası ve TOTP bağlantısı bekliyor.");
        demoPassword(column);
        sheet("Parolalar", column).show();
    }

    private void extensions() {
        new AlertDialog.Builder(owner).setTitle("Eklentiler")
                .setMessage("Android System WebView eklenti yönetimi sunmuyor. Chrome Web Mağazası kurulumu desteklenmiyor.")
                .setPositiveButton("Kapat", null).show();
    }

    private void database() {
        LinearLayout column = panel();
        message(column, "Veri servisi henüz bağlı değil. Formda yalnız örnek veri kullanın.");
        LinearLayout records = screen.column();
        TextView status = screen.label("", 15);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        add(column, "Verileri getir", () -> {
            List<DatabaseService.Record> found = DatabaseService.fetchDatabaseRecords();
            records.removeAllViews();
            if (found == null) {
                status.setText(R.string.database_fetch_disconnected);
                return;
            }
            for (DatabaseService.Record record : found) message(records, record.label() + "\n" + record.value());
            status.setText(found.isEmpty() ? "Kayıt bulunamadı." : "");
        });
        column.addView(records);
        EditText label = field("Örnek başlık", "", 80);
        EditText value = field("Örnek değer", "", 300);
        for (EditText input : java.util.Arrays.asList(label, value)) {
            input.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
            input.setImeOptions(input.getImeOptions() | EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
            column.addView(input);
        }
        add(column, "Veri ekle", () -> {
            String title = label.getText().toString().trim();
            String text = value.getText().toString().trim();
            if (title.isEmpty() || text.isEmpty()) {
                status.setText(R.string.database_missing_values);
                return;
            }
            DatabaseService.Record added = DatabaseService.addDatabaseRecord(new DatabaseService.RecordInput(title, text));
            if (added == null) {
                status.setText(R.string.database_add_disconnected);
                return;
            }
            message(records, added.label() + "\n" + added.value());
            status.setText(R.string.database_added);
            label.setText("");
            value.setText("");
        });
        column.addView(status, screen.gap(-1, -2, 8));
        demoPassword(column);
        sheet("Veritabanını gör", column).show();
    }

    private void demoPassword(LinearLayout column) {
        TextView demo = screen.label("Örnek parola ••••••••••", 15);
        column.addView(demo, screen.gap(-1, -2, 8));
        ToggleButton toggle = new ToggleButton(owner);
        toggle.setTextOff("Örneği göster");
        toggle.setTextOn("Örneği gizle");
        toggle.setChecked(false);
        toggle.setAllCaps(false);
        toggle.setMinHeight(owner.dp(48));
        toggle.setOnCheckedChangeListener((button, show) ->
                demo.setText(show ? "Örnek parola ornek-parola-42" : "Örnek parola ••••••••••"));
        column.addView(toggle, screen.gap(-1, -2, 6));
    }

    void site(BrowserActivity.Tab tab) {
        String host = UrlPolicy.host(tab.url);
        String origin = UrlPolicy.origin(tab.url);
        LinearLayout column = panel();
        if (host.isEmpty()) message(column, "Bir web sayfası açtığında site tercihleri burada görünür.");
        else {
            message(column, origin);
            message(column, tab.url.startsWith("https:") ? "HTTPS adresi" : "HTTP bağlantısı şifrelenmez.");
            message(column, owner.filterAvailable()
                    ? "Reklam filtresi " + (owner.filterEnabled(host) ? "açık" : "bu sitede kapalı")
                            + " • Engellenen istek " + tab.blocked.get()
                    : "Reklam kuralları şu anda kullanılamıyor.");
        }
        AlertDialog dialog = sheet("Site bilgisi", column);
        if (!host.isEmpty() && owner.filterAvailable()) {
            boolean enabled = owner.filterEnabled(host);
            add(column, enabled ? "Bu sitede reklam filtresini kapat" : "Bu sitede reklam filtresini aç", () -> {
                dialog.dismiss();
                if (tab == owner.current()) owner.setFilterForCurrent(!enabled);
            });
        }
        if (origin != null && owner.popupOrigins.contains(origin)) {
            add(column, "Yeni sekme oturum iznini kaldır", () -> {
                owner.popupOrigins.remove(origin);
                dialog.dismiss();
                site(tab);
            });
        }
        if (origin != null) message(column, "Kamera, mikrofon ve yaklaşık konum için sayfa erişim istediğinde karar verirsin.");
        dialog.show();
    }

    private void theme() {
        String[] names = {"Creational", "Security", "Developer"};
        String[] themes = {"creational", "cyber", "developer"};
        int checked = java.util.Arrays.asList(themes).indexOf(screen.theme());
        new AlertDialog.Builder(owner).setTitle("Tema").setSingleChoiceItems(names, checked, (dialog, which) -> {
            owner.changeTheme(themes[which]);
            dialog.dismiss();
        }).setNegativeButton("Kapat", null).show();
    }

    private void zoom() {
        new AlertDialog.Builder(owner).setTitle("Metin boyutu")
                .setMessage("Mevcut boyut %" + owner.current().textZoom + ". Sayfayı iki parmakla yakınlaştırabilirsin.")
                .setNegativeButton("Küçült", (d, i) -> owner.setZoom(-10))
                .setNeutralButton("Sıfırla", (d, i) -> owner.setZoom(0))
                .setPositiveButton("Büyüt", (d, i) -> owner.setZoom(10)).show();
    }

    private void about() {
        new AlertDialog.Builder(owner).setTitle("Browser Core Android")
                .setMessage("V1.0.18.0\n\nAndroid System WebView\nYer imi verileri bu cihazdaki uygulamaya aittir. Geçmiş bu oturumun belleğinde tutulur. Hesap ve veritabanı bağlantısı bekliyor.")
                .setPositiveButton("Kapat", null).show();
    }

    private void history() {
        LinearLayout column = panel();
        AlertDialog dialog = sheet("Geçmiş", column);
        List<BrowserRecords.Visit> visits = owner.records.visits();
        if (visits.isEmpty()) message(column, "Bu oturumda kaydedilmiş ziyaret yok.");
        else add(column, "Geçmişi temizle", () -> new AlertDialog.Builder(owner)
                .setTitle("Geçmiş temizlensin mi?").setNegativeButton("Vazgeç", null)
                .setPositiveButton("Temizle", (confirm, ignore) -> {
                    owner.records.clearHistory();
                    dialog.dismiss();
                    history();
                }).show());
        for (BrowserRecords.Visit visit : visits) {
            String date = DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(visit.visitedAt());
            add(column, date + "\n" + visit.url(), () -> {
                dialog.dismiss();
                owner.openTab(visit.url(), false);
            });
        }
        dialog.show();
    }

    void bookmarks() {
        bookmarks.list().whenComplete((entries, failure) -> owner.runOnUiThread(() -> {
            if (!owner.alive() || owner.isFinishing()) return;
            LinearLayout column = panel();
            AlertDialog dialog = sheet("Yer imleri", column);
            if (failure != null) message(column, "Yer imleri okunamadı.");
            else {
                add(column, "Yeni yer imi", () -> {
                    dialog.dismiss();
                    editBookmark(null);
                });
                if (entries.isEmpty()) message(column, "Yer imi eklediğinde burada görünür.");
                for (Bookmarks.Entry entry : entries) {
                    LinearLayout row = screen.row();
                    row.addView(screen.action(entry.title(), () -> {
                        dialog.dismiss();
                        owner.openTab(entry.url(), false);
                    }), new LinearLayout.LayoutParams(0, -2, 1f));
                    row.addView(screen.control("⋯", "Yer imi işlemleri", () -> {
                        dialog.dismiss();
                        bookmarkActions(entry);
                    }), screen.hit());
                    column.addView(row, screen.gap(-1, -2, 6));
                }
            }
            dialog.show();
        }));
    }

    private void bookmarkActions(Bookmarks.Entry entry) {
        new AlertDialog.Builder(owner).setTitle(entry.title())
                .setItems(new String[] {"Düzenle", "Sil"}, (dialog, which) -> {
                    if (which == 0) editBookmark(entry);
                    else new AlertDialog.Builder(owner).setTitle("Yer imi silinsin mi?")
                            .setMessage(entry.title()).setNegativeButton("Vazgeç", null)
                            .setPositiveButton("Sil", (confirm, choice) -> bookmarks.remove(entry.id())
                                    .whenComplete((ignored, failure) -> owner.runOnUiThread(() -> {
                                        if (!owner.alive() || owner.isFinishing()) return;
                                        if (failure != null) owner.toast("Yer imi silinemedi.");
                                        bookmarks();
                                    }))).show();
                }).setNegativeButton("Kapat", null).show();
    }

    private void editBookmark(Bookmarks.Entry existing) {
        BrowserActivity.Tab tab = owner.current();
        LinearLayout form = panel();
        EditText title = field("Başlık", existing == null ? tab.title : existing.title(), 250);
        EditText url = field("HTTP(S) adresi", existing == null ? tab.url : existing.url(), 8192);
        url.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        form.addView(title);
        form.addView(url);
        AlertDialog dialog = new AlertDialog.Builder(owner)
                .setTitle(existing == null ? "Yer imi ekle" : "Yer imini düzenle")
                .setView(form).setNegativeButton("Vazgeç", null).setPositiveButton("Kaydet", null).create();
        dialog.setOnShowListener(ignored -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(button -> {
            if (Bookmarks.cleanTitle(title.getText().toString()).isEmpty()) {
                title.setError("Bir başlık girin.");
                return;
            }
            String address = UrlPolicy.site(url.getText().toString().trim());
            if (address == null) {
                url.setError("Geçerli bir HTTP(S) adresi girin.");
                return;
            }
            button.setEnabled(false);
            bookmarks.save(existing == null ? 0 : existing.id(), title.getText().toString(), address)
                    .whenComplete((result, failure) -> owner.runOnUiThread(() -> {
                        if (!owner.alive() || owner.isFinishing()) return;
                        if (failure == null) {
                            dialog.dismiss();
                            owner.toast("Yer imi kaydedildi.");
                        } else {
                            button.setEnabled(true);
                            owner.toast("Yer imi kaydedilemedi.");
                        }
                    }));
        }));
        dialog.show();
    }

    private EditText field(String hint, String text, int limit) {
        EditText item = new EditText(owner);
        item.setSingleLine(true);
        item.setHint(hint);
        item.setText(text);
        item.setFilters(new InputFilter[] {new InputFilter.LengthFilter(limit)});
        return item;
    }

    void pageMenu(String url) {
        new AlertDialog.Builder(owner).setTitle(UrlPolicy.origin(url))
                .setItems(new String[] {"Yeni sekmede aç", "Adresi kopyala", "Paylaş"}, (d, which) -> {
                    switch (which) {
                        case 0 -> owner.openTab(url, false);
                        case 1 -> ((ClipboardManager) owner.getSystemService(Context.CLIPBOARD_SERVICE))
                                .setPrimaryClip(ClipData.newPlainText("Web adresi", url));
                        case 2 -> {
                            Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, url);
                            owner.startActivity(Intent.createChooser(share, "Web adresini paylaş"));
                        }
                        default -> { }
                    }
                }).setNegativeButton("Kapat", null).show();
    }

    void offerDownload(BrowserActivity.Tab tab, WebView view, DownloadQueue.Offer offer) {
        if (downloadPrompt != null) return;
        long epoch = tab.epoch;
        AlertDialog prompt = new AlertDialog.Builder(owner).setTitle("Dosya indirilsin mi?")
                .setMessage(offer.filename() + "\n" + Formatter.formatFileSize(owner, offer.size()) + "\n"
                        + UrlPolicy.origin(offer.address()) + "\n\nDoğrulama tamamlanınca hedef konumu seçebilirsin.")
                .setNegativeButton("Vazgeç", null)
                .setPositiveButton("İndir", (dialog, choice) -> {
                    if (owner.interactive(tab, view) && tab.epoch == epoch) {
                        if (!transfers.enqueue(offer, () -> owner.runOnUiThread(this::updateDownloads))) {
                            owner.toast("Önce açık indirme işlemini tamamla veya iptal et.");
                        } else downloads();
                    }
                }).create();
        prompt.setOnDismissListener(dialog -> {
            if (downloadPrompt == prompt) downloadPrompt = null;
        });
        downloadPrompt = prompt;
        prompt.show();
    }

    void dismissDownloadPrompt() {
        if (downloadPrompt != null) downloadPrompt.dismiss();
    }

    private void downloads() {
        if (downloadPanel != null) return;
        downloadRows = panel();
        downloadPanel = sheet("İndirmeler", downloadRows);
        downloadPanel.setOnDismissListener(dialog -> {
            downloadPanel = null;
            downloadRows = null;
            ui.removeCallbacks(refreshDownloads);
        });
        updateDownloads();
        downloadPanel.show();
    }

    private void updateDownloads() {
        if (downloadRows == null || !owner.alive()) return;
        ui.removeCallbacks(refreshDownloads);
        downloadRows.removeAllViews();
        List<DownloadQueue.Task> tasks = transfers.list();
        if (tasks.isEmpty()) message(downloadRows, "Bu oturumda indirme yok.");
        boolean working = false;
        for (DownloadQueue.Task task : tasks) {
            String state = switch (task.state) {
                case FETCHING -> "% " + ((task.bytes * 100) / task.offer.size());
                case READY -> "Hedef seçilebilir";
                case SAVING -> "Kaydediliyor";
                case SAVED -> "Kaydedildi";
                case CANCELLED -> "İptal edildi";
                case FETCH_FAILED -> "Dosya indirilemedi veya boyut doğrulanamadı";
                case SAVE_FAILED -> "Dosya tam kaydedilemedi. Hedefte eksik bir dosya kalmış olabilir.";
            };
            message(downloadRows, task.offer.filename() + "\n" + state);
            if (task.state == DownloadQueue.State.FETCHING || task.state == DownloadQueue.State.SAVING) working = true;
            if (task.state == DownloadQueue.State.READY) add(downloadRows, "Hedef seç", () -> selectDestination(task));
            if (task.state == DownloadQueue.State.READY || task.state == DownloadQueue.State.FETCHING) {
                add(downloadRows, "İptal et", () -> {
                    transfers.cancel(task);
                    updateDownloads();
                });
            }
        }
        if (working) ui.postDelayed(refreshDownloads, 650);
    }

    private void selectDestination(DownloadQueue.Task task) {
        if (destinationTask != null || task.state != DownloadQueue.State.READY) return;
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(task.offer.mimeType()).putExtra(Intent.EXTRA_TITLE, task.offer.filename())
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        try {
            destinationTask = task;
            owner.startActivityForResult(save, SAVE_DOWNLOAD);
        } catch (ActivityNotFoundException failure) {
            destinationTask = null;
            owner.toast("Hedef seçici açılamadı.");
        }
    }

    void activityResult(int request, int result, Intent data) {
        if (request != SAVE_DOWNLOAD) return;
        DownloadQueue.Task task = destinationTask;
        destinationTask = null;
        if (result == Activity.RESULT_OK && task != null && data != null) {
            transfers.save(task, data.getData(), () -> owner.runOnUiThread(this::updateDownloads));
        }
        updateDownloads();
    }

    private LinearLayout panel() {
        LinearLayout column = screen.column();
        column.setPadding(owner.dp(20), owner.dp(10), owner.dp(20), owner.dp(10));
        return column;
    }

    private AlertDialog sheet(String title, LinearLayout content) {
        ScrollView scroll = new ScrollView(owner);
        scroll.addView(content, new ScrollView.LayoutParams(-1, -2));
        return new AlertDialog.Builder(owner).setTitle(title).setView(scroll).setNegativeButton("Kapat", null).create();
    }

    private void add(LinearLayout column, String text, Runnable click) {
        column.addView(screen.action(text, click), screen.gap(-1, -2, 6));
    }

    private void message(LinearLayout column, String text) {
        TextView label = screen.label(text, 15);
        label.setTextIsSelectable(true);
        column.addView(label, screen.gap(-1, -2, 8));
    }

    void close() {
        dismissDownloadPrompt();
        if (downloadPanel != null) downloadPanel.dismiss();
        transfers.close();
    }
}
