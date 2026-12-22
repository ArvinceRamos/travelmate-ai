import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../services/firebase";
import { profilePhoto } from "../utils/avatar";

/** The uploaded photo, else the Google one; updates as soon as it is changed in Settings. */
export function useProfilePhoto(user) {
  const uid = user?.uid || "";
  const [profile, setProfile] = useState({ uid: "", data: null });

  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(
      doc(db, "users", uid),
      (snap) => setProfile({ uid, data: snap.exists() ? snap.data() : null }),
      (err) => console.warn("Loading the profile photo failed:", err?.code || err?.message)
    );
  }, [uid]);

  return profilePhoto(user, profile.uid === uid ? profile.data : null);
}
