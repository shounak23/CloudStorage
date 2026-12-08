import { UAParser } from "ua-parser-js";

export const getDeviceName = (userAgent = "") => {
  const parser = new UAParser(userAgent);
  const browser = parser.getBrowser().name; // "Chrome"
  const os = parser.getOS().name; // "Windows"

  console.log(
    "device name",
    browser && os ? `${browser} on ${os}` : browser || os || "Unknown device",
  );
  return browser && os
    ? `${browser} on ${os}`
    : browser || os || "Unknown device";
};
