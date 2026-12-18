// api.js
// Talks to the Java backend. Every page uses api() instead of calling Firebase.

// On your own computer the backend runs on port 8080.
// For the published site, put your deployed backend address here (ending in /api).
const PRODUCTION_API_URL = "https://YOUR-BACKEND-ADDRESS/api";

export const API_URL = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? "http://localhost:8080/api"
  : PRODUCTION_API_URL;

const TOKEN_KEY = "medicaide_token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = token => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

// api("/appointments")  or  api("/appointments", { method: "POST", body: {...} })
// Returns the JSON reply. Throws an Error with the server's message if something goes wrong.
export async function api(path, { method = "GET", body } = {}) {

  const headers = { "Content-Type": "application/json" };
  const token = getToken();

  if (token) {
    headers["Authorization"] = "Bearer " + token;
  }

  let response;

  try {
    response = await fetch(API_URL + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (error) {
    throw new Error("Cannot reach the server. Is the backend running?");
  }

  let data = {};

  try {
    data = await response.json();
  } catch (error) {
    // some replies have no body
  }

  if (!response.ok) {
    const problem = new Error(data.error || "Something went wrong. Please try again.");
    problem.status = response.status;
    throw problem;
  }

  return data;
}
