import mongoose from "mongoose";
const REFRESH_DAYS = 7;

const sessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    // hash of the refresh token (never store the raw token)
    refreshTokenHash: {
      type: String,
      required: true,
    },

    // previous token hash, accepted only during the grace window
    prevRefreshTokenHash: {
      type: String,
      default: null,
    },

    rotatedAt: {
      type: Date,
      default: null,
    },

    // device info shown in the "Active devices" list
    deviceName: {
      type: String, // e.g. "Chrome on Windows"
      default: "Unknown device",
    },

    ip: {
      type: String,
      required: true,
    },

    userAgent: {
      type: String,
      required: true,
    },

    isValid: {
      type: Boolean,
      default: true,
    },

    revokedAt: {
      type: Date,
      default: null,
    },

    revokedReason: {
      type: String, // "logout" | "logout_all" | "replaced" | "device_limit" | "reuse_detected" | "password_change"
      default: null,
    },

    loginTime: {
      type: Date,
      default: Date.now,
    },

    lastActive: {
      type: Date,
      default: Date.now,
    },

    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + REFRESH_DAYS * 24 * 60 * 60 * 1000), // 7 days
    },
  },
  { timestamps: true },
);

// Auto delete expired sessions from DB
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// fast lookup of a user's active sessions (device limit, session list)
sessionSchema.index({ userId: 1, isValid: 1, lastActive: -1 });

export const Session = mongoose.model("Session", sessionSchema);
