/** Stable pseudo-random 0..n-1 from string id */
function bucket(id: string, n: number) {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) >>> 0;
  }
  return h % n;
}

const ZONE_COVERS = [
  "https://images.unsplash.com/photo-1480714378408-67cf0d13bc1b?auto=format&fit=crop&w=400&h=240&q=80",
  "https://images.unsplash.com/photo-1449824913935-59a10b8d2000?auto=format&fit=crop&w=400&h=240&q=80",
  "https://images.unsplash.com/photo-1514565131-fce0801e5785?auto=format&fit=crop&w=400&h=240&q=80",
  "https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?auto=format&fit=crop&w=400&h=240&q=80",
  "https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=400&h=240&q=80",
  "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=400&h=240&q=80",
  "https://images.unsplash.com/photo-1477959858617-67f85cf4f290?auto=format&fit=crop&w=400&h=240&q=80",
  "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=400&h=240&q=80",
  "https://images.unsplash.com/photo-1519501025264-65ba15a82390?auto=format&fit=crop&w=400&h=240&q=80",
  "https://images.unsplash.com/photo-1526779259212-939e64788e3c?auto=format&fit=crop&w=400&h=240&q=80",
  "https://images.unsplash.com/photo-1496568816309-51d7c20e3b21?auto=format&fit=crop&w=400&h=240&q=80",
  "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=400&h=240&q=80"
];

const QUEST_THUMBS = [
  "https://images.unsplash.com/photo-1533174072545-7a4b6ad7a6c3?auto=format&fit=crop&w=160&h=160&q=80",
  "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=160&h=160&q=80",
  "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=160&h=160&q=80",
  "https://images.unsplash.com/photo-1527004013197-933c4bb611b3?auto=format&fit=crop&w=160&h=160&q=80",
  "https://images.unsplash.com/photo-1501281668745-f7f57925c3b4?auto=format&fit=crop&w=160&h=160&q=80",
  "https://images.unsplash.com/photo-1511632765486-a01980e01a18?auto=format&fit=crop&w=160&h=160&q=80",
  "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=160&h=160&q=80",
  "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=160&h=160&q=80"
];

export function zoneCoverPlaceholderUrl(zoneId: string): string {
  return ZONE_COVERS[bucket(zoneId, ZONE_COVERS.length)]!;
}

export function questThumbPlaceholderUrl(questId: string): string {
  return QUEST_THUMBS[bucket(questId, QUEST_THUMBS.length)]!;
}

export function avatarPlaceholderUrl(seed: string): string {
  const id = encodeURIComponent(seed.slice(0, 48));
  return `https://api.dicebear.com/7.x/avataaars/svg?seed=${id}`;
}
