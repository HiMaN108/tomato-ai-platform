import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { User } from "./types";

const API_URL = process.env.API_URL ?? "http://localhost:8080";

export const homeFor = (user: User) => (user.role === "admin" ? "/admin" : "/team");

async function get(path: string): Promise<Response> {
  const cookie = (await cookies()).toString();
  return fetch(`${API_URL}/api${path}`, { headers: { cookie }, cache: "no-store" });
}

export async function getUser(): Promise<User | null> {
  const res = await get("/auth/me");
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json();
}

/** Sends people to the right page. The backend checks access again on every request. */
export async function requireRole(role: User["role"]): Promise<User> {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.role !== role) redirect(homeFor(user));
  return user;
}

export async function getData<T>(path: string): Promise<T> {
  const res = await get(path);
  if (res.status === 401) redirect("/login");
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json();
}

/** Like getData, but null when the thing does not exist or belongs to someone else. */
export async function findData<T>(path: string): Promise<T | null> {
  const res = await get(path);
  if (res.status === 404 || res.status === 400) return null;
  if (res.status === 401) redirect("/login");
  if (!res.ok) throw new Error(`Backend returned ${res.status}`);
  return res.json();
}
