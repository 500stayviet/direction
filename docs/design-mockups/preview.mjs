// Run with node preview.mjs [mockup-name] to preview one HTML/PNG pair on this PC.
import fs from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";

const name = process.argv[2] || "chat-empty-clean";
if (!/^[a-zA-Z0-9_-]+$/.test(name)) throw Error("Use the file name without its extension.");
const host = "127.0.0.1";
const port = 4179;
const pages = new Map();
for (const ext of ["html", "png"]) {
  const file = fileURLToPath(new URL(name + "." + ext, import.meta.url));
  if (fs.existsSync(file) && fs.lstatSync(file).isFile()) {
    pages.set("/" + name + "." + ext, file);
  }
}
if (!pages.size) throw Error("No matching HTML or PNG file.");
const first = pages.keys().next().value;
http.createServer((req, res) => {
  const file = pages.get(req.url === "/" ? first : req.url);
  if (!file || req.headers.host !== host + ":" + port || !["GET", "HEAD"].includes(req.method)) {
    res.writeHead(404).end();
    return;
  }
  fs.readFile(file, (error, data) => {
    if (error) return res.writeHead(404).end();
    res.writeHead(200, {
      "Content-Type": file.endsWith(".png") ? "image/png" : "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
    });
    res.end(data);
  });
}).listen(port, host, () => console.log("http://" + host + ":" + port + first));
