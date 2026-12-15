// Media page helpers (2026-12-15).
import assert from "node:assert/strict";
import { videoEmbed } from "@/lib/media";
import { describeChange } from "@/lib/organizer";

const yt = videoEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30");
assert.equal(yt?.site, "YouTube");
assert.equal(yt?.embed, "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
assert.equal(yt?.thumb, "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
assert.equal(videoEmbed("https://youtu.be/dQw4w9WgXcQ")?.embed, "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
assert.equal(videoEmbed("https://m.youtube.com/shorts/abcDEF12345")?.embed, "https://www.youtube-nocookie.com/embed/abcDEF12345");
assert.equal(videoEmbed("https://vimeo.com/123456789")?.embed, "https://player.vimeo.com/video/123456789");
assert.equal(videoEmbed("https://www.facebook.com/someone/videos/1234567890/")?.site, "Facebook");
assert.ok(videoEmbed("https://www.facebook.com/someone/videos/1234567890/")!.embed.startsWith("https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Fwww.facebook.com"));
assert.equal(videoEmbed("http://www.youtube.com/watch?v=dQw4w9WgXcQ"), null, "https only");
assert.equal(videoEmbed("https://evil.example.com/watch?v=dQw4w9WgXcQ"), null);
assert.equal(videoEmbed("https://www.youtube.com/watch?v=<script>"), null);
assert.equal(videoEmbed("not a link"), null);
assert.equal(videoEmbed(null), null);

const c = (n: string, name: string | null = "Demo Classmate") => describeChange({ action: "media", name, reunion: null, old: null, new: n });
assert.equal(c("media photo waiting for approval"), "sent a photo to Media (waiting for approval)");
assert.equal(c("media video added"), "added a video link to Media");
assert.equal(c("media approved"), "approved a Media item from Demo Classmate");
assert.equal(c("media turned down"), "turned down a Media item from Demo Classmate");
assert.equal(c("media album added", "Senior year"), 'added the Media album "Senior year"');
console.log("media ok");
