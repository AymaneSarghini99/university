import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

/** Team photos live in the "avatars" bucket; the path is saved on profiles.avatar_url (set in the ops app). */
const BUCKET = "avatars";

export type MyProfile = { fullName: string | null; photoUrl: string | null };

/** The signed-in person's name and photo, shared with the ops app's Team settings. */
export function useMyProfile(userId: string | null | undefined): MyProfile {
  const [profile, setProfile] = useState<MyProfile>({ fullName: null, photoUrl: null });

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void (async () => {
      let { data, error } = await supabase
        .from("profiles")
        .select("full_name, avatar_url")
        .eq("id", userId)
        .maybeSingle();
      if (error && /avatar_url/.test(error.message)) {
        ({ data, error } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle());
      }
      if (cancelled || error || !data) return;
      const row = data as { full_name?: string | null; avatar_url?: string | null };
      setProfile({
        fullName: row.full_name?.trim() || null,
        photoUrl: row.avatar_url ? supabase.storage.from(BUCKET).getPublicUrl(row.avatar_url).data.publicUrl : null,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return profile;
}

/** "Aymane Sarghini" → "AS". */
function initialsOf(name: string): string {
  const words = name.trim().split(/[\s@._-]+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? words[1][0] : "")).toUpperCase() || "?";
}

/** Round photo, or initials on the brand gradient when there is no photo. */
export function MyAvatar({
  name,
  photoUrl,
  className,
}: {
  name: string;
  photoUrl: string | null;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [photoUrl]);

  if (photoUrl && !broken) {
    return (
      <img
        src={photoUrl}
        alt={name}
        onError={() => setBroken(true)}
        className={cn("shrink-0 rounded-full object-cover", className)}
      />
    );
  }
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand to-brand-dark font-semibold text-white",
        className,
      )}
    >
      {initialsOf(name)}
    </div>
  );
}
