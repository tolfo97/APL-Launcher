/* ============================================================
   aerial.js: Apple's Aerial videos, relayed on this screen only (127.0.0.1).

   Apple's server (sylvan.apple.com) only answers over https since December 2026: its http
   address now redirects there. Its certificate comes from Apple's own authority (Apple Root CA),
   which the screens' browsers don't know, so no Aerial video started any more (#72, #77). Fetched
   here over https with that root certificate checked: the official one (apple.com/appleca,
   SHA-256 B0:B1:73:0E:CB:C7:FF:45:05:14:2C:49:F1:29:5E:6E:DA:6B:CA:ED:7E:2C:68:C5:BE:91:B5:A1:10:01:F0:24),
   so the check stays a real one. The player's range requests are passed on, so it streams and
   seeks as it would from Apple. Only Apple's Aerial videos: nothing else goes through.
   The same code is in launcher/bridge/service.js (Samsung's web bridge, one file) and, in C#,
   in overlay/bridge/Program.cs (Samsung's .NET bridge).
   ============================================================ */
"use strict";

var https = require("https");

var APPLE_ROOT_CA = "-----BEGIN CERTIFICATE-----\n" +
    "MIIEuzCCA6OgAwIBAgIBAjANBgkqhkiG9w0BAQUFADBiMQswCQYDVQQGEwJVUzET\n" +
    "MBEGA1UEChMKQXBwbGUgSW5jLjEmMCQGA1UECxMdQXBwbGUgQ2VydGlmaWNhdGlv\n" +
    "biBBdXRob3JpdHkxFjAUBgNVBAMTDUFwcGxlIFJvb3QgQ0EwHhcNMDYwNDI1MjE0\n" +
    "MDM2WhcNMzUwMjA5MjE0MDM2WjBiMQswCQYDVQQGEwJVUzETMBEGA1UEChMKQXBw\n" +
    "bGUgSW5jLjEmMCQGA1UECxMdQXBwbGUgQ2VydGlmaWNhdGlvbiBBdXRob3JpdHkx\n" +
    "FjAUBgNVBAMTDUFwcGxlIFJvb3QgQ0EwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAw\n" +
    "ggEKAoIBAQDkkakJH5HbHkdQ6wXtXnmELes2oldMVeyLGYne+Uts9QerIjAC6Bg+\n" +
    "+FAJ039BqJj50cpmnCRrEdCju+QbKsMflZ56DKRHi1vUFjczy8QPTc4UadHJGXL1\n" +
    "XQ7Vf1+b8iUDulWPTV0N8WQ1IxVLFVkds5T39pyez1C6wVhQZ48ItCD3y6wsIG9w\n" +
    "tj8BMIy3Q88PnT3zK0koGsj+zrW5DtleHNbLPbU6rfQPDgCSC7EhFi501TwN22IW\n" +
    "q6NxkkdTVcGvL0Gz+PvjcM3mo0xFfh9Ma1CWQYnEdGILEINBhzOKgbEwWOxaBDKM\n" +
    "aLOPHd5lc/9nXmW8Sdh2nzMUZaF3lMktAgMBAAGjggF6MIIBdjAOBgNVHQ8BAf8E\n" +
    "BAMCAQYwDwYDVR0TAQH/BAUwAwEB/zAdBgNVHQ4EFgQUK9BpR5R2Cf70a40uQKb3\n" +
    "R01/CF4wHwYDVR0jBBgwFoAUK9BpR5R2Cf70a40uQKb3R01/CF4wggERBgNVHSAE\n" +
    "ggEIMIIBBDCCAQAGCSqGSIb3Y2QFATCB8jAqBggrBgEFBQcCARYeaHR0cHM6Ly93\n" +
    "d3cuYXBwbGUuY29tL2FwcGxlY2EvMIHDBggrBgEFBQcCAjCBthqBs1JlbGlhbmNl\n" +
    "IG9uIHRoaXMgY2VydGlmaWNhdGUgYnkgYW55IHBhcnR5IGFzc3VtZXMgYWNjZXB0\n" +
    "YW5jZSBvZiB0aGUgdGhlbiBhcHBsaWNhYmxlIHN0YW5kYXJkIHRlcm1zIGFuZCBj\n" +
    "b25kaXRpb25zIG9mIHVzZSwgY2VydGlmaWNhdGUgcG9saWN5IGFuZCBjZXJ0aWZp\n" +
    "Y2F0aW9uIHByYWN0aWNlIHN0YXRlbWVudHMuMA0GCSqGSIb3DQEBBQUAA4IBAQBc\n" +
    "NplMLXi37Yyb3PN3m/J20ncwT8EfhYOFG5k9RzfyqZtAjizUsZAS2L70c5vu0mQP\n" +
    "y3lPNNiiPvl4/2vIB+x9OYOLUyDTOMSxv5pPCmv/K/xZpwUJfBdAVhEedNO3iyM7\n" +
    "R6PVbyTi69G3cN8PReEnyvFteO3ntRcXqNx+IjXKJdXZD9Zr1KIkIxH3oayPc4Fg\n" +
    "xhtbCS+SsvhESPBgOJ4V9T0mZyCKM2r3DYLP3uujL/lTaltkwGMzd/c6ByxW69oP\n" +
    "IQ7aunMZT7XZNn/Bh1XZp5m5MkL72NVxnn6hUrcbvZNCJBIqxw8dtk2cXmPIS4AX\n" +
    "UKqK1drk/NAJBzewdXUh\n" +
    "-----END CERTIFICATE-----\n";

/* /aerial/Videos/<name>.mov or /aerial/Aerials/2x/Videos/<name>.mov: the two folders of Apple's list */
var AERIAL_RE = /^\/aerial\/((?:Aerials\/2x\/)?Videos\/[A-Za-z0-9_.-]+\.mov)$/;
var KEEP = ["content-type", "content-length", "content-range", "accept-ranges", "last-modified", "etag"];

function relay(req, res, path) {
    var m = AERIAL_RE.exec(path || "");
    if (!m || (req.method !== "GET" && req.method !== "HEAD")) { res.writeHead(403); res.end(); return; }
    var headers = {};
    if (req.headers.range) headers.Range = req.headers.range;
    var done = false;
    var up = https.request({ host: "sylvan.apple.com", port: 443, path: "/" + m[1], method: req.method,
                             headers: headers, ca: APPLE_ROOT_CA, servername: "sylvan.apple.com" }, function (r) {
        var out = { "Access-Control-Allow-Origin": "*" };
        KEEP.forEach(function (h) { if (r.headers[h]) out[h] = r.headers[h]; });
        if (!out["accept-ranges"]) out["accept-ranges"] = "bytes";
        res.writeHead(r.statusCode || 502, out);
        r.pipe(res);
        r.on("end", function () { done = true; });
    });
    up.on("error", function () {
        if (!res.headersSent) res.writeHead(502);
        res.end();
    });
    // The player let go (a seek, another video): Apple's answer is dropped too
    res.on("close", function () { if (!done) { try { up.abort(); } catch (e) {} } });
    up.end();
}

module.exports = { relay: relay, AERIAL_RE: AERIAL_RE, APPLE_ROOT_CA: APPLE_ROOT_CA };
