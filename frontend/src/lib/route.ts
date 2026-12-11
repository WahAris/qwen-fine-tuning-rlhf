import { useEffect, useState } from "react";

export type Route =
  | { name: "masuk" }
  | { name: "daftar" }
  | { name: "privasi" }
  | { name: "penggunaan" }
  | { name: "admin" }
  | { name: "chat"; conversationId: string | null };

function parse(hash: string): Route {
  const path = hash.replace(/^#/, "") || "/";
  if (path === "/masuk") return { name: "masuk" };
  if (path === "/daftar") return { name: "daftar" };
  if (path === "/privasi") return { name: "privasi" };
  if (path === "/penggunaan") return { name: "penggunaan" };
  if (path === "/admin") return { name: "admin" };
  const m = path.match(/^\/c\/([0-9a-f-]{36})$/i);
  return { name: "chat", conversationId: m ? m[1] : null };
}

export function navigate(path: string) {
  window.location.hash = path;
}

/** Router hash kecil: hanya 4 halaman, aplikasi hanya berjalan lokal. */
export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parse(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}
