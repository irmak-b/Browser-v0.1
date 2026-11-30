package dev.browsercore.mobile;

record PopupIntent(String target, long at, long document) {
    boolean matches(String address, long now, long currentDocument) {
        return document == currentDocument && now >= at && now - at <= 900 && target.equals(address);
    }
}
