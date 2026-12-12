import { assert, test } from "./t.mts";
import { isPhoto, MAX_IMAGE_CHARS, photoCheckBody, photoCheckMessages, readPhotoAnswer } from "../src/photo-check.ts";

const problems = [
  { id: "aphids", name: "Aphids", signs: "Small green insects under leaves" },
  { id: "slugs", name: "Slugs" },
  { id: "mildew", name: "Powdery mildew" },
];
const reply = (content: unknown) => ({ choices: [{ message: { content } }] });

test("photo check: the question lists only the crop's problems, and only known symptoms", () => {
  const m = photoCheckMessages("Kale", problems, ["holes", "<script>", 3, "yellow"], "data:image/jpeg;base64,AAAA");
  const system = m[0].content as string;
  assert.ok(system.includes("- aphids: Aphids (Small green insects under leaves)"));
  assert.ok(system.includes("- slugs: Slugs\n"));
  assert.ok(system.includes("photo of their kale"));
  const user = m[1].content as { type: string; text?: string; image_url?: { url: string } }[];
  assert.equal(user[0].text, "They noticed: holes in leaves, yellow leaves.");
  assert.equal(user[1].image_url!.url, "data:image/jpeg;base64,AAAA");
  assert.equal((photoCheckMessages("Kale", problems, [], "x")[1].content as { text?: string }[])[0].text, "They noticed: nothing specific.");
  assert.deepEqual(Object.keys(photoCheckBody("m", m)).sort(), ["max_tokens", "messages", "model", "temperature"]);
});

test("photo check: only ids from the list come back, at most two more, none twice", () => {
  assert.deepEqual(readPhotoAnswer(reply('Sure! {"likely":"aphids","also":["slugs","aphids","blight","slugs","mildew"],"seen":"Little bugs."}'), problems), { likely: "aphids", also: ["slugs", "mildew"], seen: "Little bugs." });
  assert.deepEqual(readPhotoAnswer(reply('{"likely":"root-rot","also":[1,"mildew"]}'), problems), { likely: null, also: ["mildew"], seen: null });
  assert.equal(readPhotoAnswer(reply("I can't see a plant."), problems), null);
  assert.equal(readPhotoAnswer(reply('{"likely": '), problems), null);
  assert.equal(readPhotoAnswer({ error: "rate limited" }, problems), null);
  assert.equal(readPhotoAnswer(null, problems), null);
});

test("photo check: a photo is a data: image, and not too big", () => {
  assert.ok(isPhoto("data:image/png;base64,AAAA"));
  assert.ok(!isPhoto("https://example.com/leaf.jpg"));
  assert.ok(!isPhoto(42));
  assert.ok(!isPhoto("data:image/png;base64," + "A".repeat(MAX_IMAGE_CHARS)));
});
