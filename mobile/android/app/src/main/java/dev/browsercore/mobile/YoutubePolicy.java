package dev.browsercore.mobile;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

final class YoutubePolicy {
    static final List<String> HOSTS = Collections.unmodifiableList(
            Arrays.asList("youtube.com", "www.youtube.com", "m.youtube.com"));

    private YoutubePolicy() {}
}
