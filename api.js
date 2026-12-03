// Talks to the Express + MongoDB backend.
// Every request carries the Firebase login token so the server knows who is calling.
import { auth } from "./firebase.js";

export const API_BASE = window.MEDICAIDE_API || "http://localhost:5000/api";

async function request(method, path, body) {
  const user = auth.currentUser;
  if (!user) throw new Error("You are not signed in.");

  const token = await user.getIdToken();

  const res = await fetch(API_BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: body ? JSON.stringify(body) : undefined
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  get: path => request("GET", path),
  post: (path, body) => request("POST", path, body)
};
