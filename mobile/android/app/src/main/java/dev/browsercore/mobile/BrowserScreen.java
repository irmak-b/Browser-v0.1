package dev.browsercore.mobile;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

final class BrowserScreen {
    private final Context context;
    private int surface;
    private int ink;
    private int accent;
    private int tint;
    private int mascot;
    private String theme;

    BrowserScreen(Context context, String theme) {
        this.context = context;
        apply(theme);
    }

    void apply(String theme) {
        this.theme = theme;
        switch (theme) {
            case "cyber" -> colors(0xffedf4f7, 0xff122c37, 0xff185572, 0xffd9e9ef, R.drawable.cyber_w);
            case "developer" -> colors(0xfff1f0f8, 0xff292044, 0xff514182, 0xffe7e1f0, R.drawable.developer_w);
            default -> {
                this.theme = "creational";
                colors(0xfff5f7f2, 0xff20332c, 0xff1c5a4a, 0xffe0ece2, R.drawable.creational_w);
            }
        }
    }

    private void colors(int surface, int ink, int accent, int tint, int mascot) {
        this.surface = surface;
        this.ink = ink;
        this.accent = accent;
        this.tint = tint;
        this.mascot = mascot;
    }

    int surface() { return surface; }
    int ink() { return ink; }
    int accent() { return accent; }
    String theme() { return theme; }

    int dp(int value) {
        return Math.round(value * context.getResources().getDisplayMetrics().density);
    }

    ColorStateList controlColors() {
        int[][] states = {{-android.R.attr.state_enabled}, {}};
        return new ColorStateList(states, new int[] {0xff828782, accent});
    }

    LinearLayout row() {
        LinearLayout row = new LinearLayout(context);
        row.setGravity(Gravity.CENTER_VERTICAL);
        return row;
    }

    LinearLayout column() {
        LinearLayout row = new LinearLayout(context);
        row.setOrientation(LinearLayout.VERTICAL);
        return row;
    }

    LinearLayout.LayoutParams hit() { return new LinearLayout.LayoutParams(dp(48), dp(48)); }

    Button control(String glyph, String name, Runnable action) {
        Button button = new Button(context, null, android.R.attr.borderlessButtonStyle);
        button.setPadding(0, 0, 0, 0);
        button.setMinWidth(dp(48));
        button.setMinHeight(dp(48));
        button.setText(glyph);
        button.setTextColor(controlColors());
        button.setTextSize(22);
        button.setContentDescription(name);
        button.setTooltipText(name);
        button.setAllCaps(false);
        button.setOnClickListener(view -> action.run());
        return button;
    }

    Button action(String title, Runnable action) {
        Button button = new Button(context);
        button.setText(title);
        button.setAllCaps(false);
        button.setTextColor(ink);
        button.setGravity(Gravity.CENTER);
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x331c5a4a), pill(), null));
        button.setPadding(dp(16), dp(8), dp(16), dp(8));
        button.setMinHeight(dp(48));
        button.setOnClickListener(view -> action.run());
        return button;
    }

    TextView label(String text, int size) {
        TextView label = new TextView(context);
        label.setText(text);
        label.setTextSize(size);
        label.setTextColor(ink);
        return label;
    }

    GradientDrawable pill() {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(tint);
        shape.setCornerRadius(dp(16));
        return shape;
    }

    View home(Runnable openAddress, Runnable openBookmarks) {
        LinearLayout content = centerColumn();
        ImageView image = new ImageView(context);
        image.setImageResource(mascot);
        image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        image.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        content.addView(image, new LinearLayout.LayoutParams(dp(100), dp(100)));
        TextView title = label("Yeni sekme", 28);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);
        content.addView(title, gap(-2, -2, 12));
        content.addView(action("Adres veya arama", openAddress), gap(dp(224), -2, 20));
        content.addView(action("Yer imleri", openBookmarks), gap(dp(224), -2, 8));
        ScrollView scroll = centeredScroll(content);
        scroll.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[] {surface, tint}));
        return scroll;
    }

    View message(String title, String description, String button, Runnable action) {
        LinearLayout content = centerColumn();
        TextView heading = label(title, 22);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        heading.setGravity(Gravity.CENTER);
        content.addView(heading);
        TextView details = label(description, 16);
        details.setGravity(Gravity.CENTER);
        content.addView(details, gap(-1, -2, 6));
        if (action != null) content.addView(action(button, action), gap(-2, -2, 16));
        return centeredScroll(content);
    }

    private LinearLayout centerColumn() {
        LinearLayout content = column();
        content.setGravity(Gravity.CENTER);
        content.setPadding(dp(22), dp(22), dp(22), dp(22));
        return content;
    }

    private ScrollView centeredScroll(LinearLayout content) {
        ScrollView scroll = new ScrollView(context);
        scroll.setFillViewport(true);
        scroll.addView(content, new ScrollView.LayoutParams(-1, -2));
        return scroll;
    }

    LinearLayout.LayoutParams gap(int width, int height, int top) {
        LinearLayout.LayoutParams result = new LinearLayout.LayoutParams(width, height);
        result.topMargin = dp(top);
        return result;
    }
}
