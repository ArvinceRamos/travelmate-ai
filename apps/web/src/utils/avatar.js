// Profile photos live on the user's Firestore document as a small data URL:
// Firebase Storage needs the paid Blaze plan, and Auth's photoURL is too short.

export const AVATAR_SIZE = 256;
export const AVATAR_MAX_CHARS = 90_000;
const QUALITIES = [0.88, 0.78, 0.66, 0.5, 0.35];

/** First JPEG small enough to store; `encode(quality)` returns a data URL. */
export function smallestFittingAvatar(encode) {
  for (const quality of QUALITIES) {
    const url = encode(quality);
    if (/^data:image\/jpeg;base64,./.test(url) && url.length <= AVATAR_MAX_CHARS) return url;
  }
  throw new Error("This photo couldn’t be made small enough. Please try another one.");
}

export function profilePhoto(user, profile) {
  return profile?.avatarDataUrl || user?.photoURL || "";
}
