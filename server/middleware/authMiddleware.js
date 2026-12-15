import { Session } from "../models/session.model.js";
import { User } from "../models/user.model.js";
import { ApiError } from "../utils/apiError.js";
import jwt from "jsonwebtoken";
import { hashToken } from "../utils/hashToken.js";

const ACTIVE_UPDATE_MS = 1000 * 60;

export const isAuthenticated = async (req, res, next) => {
  try {
    // 1. access token from header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new ApiError(401, "Unauthorized - No token provided");
    }

    const accessToken = authHeader.split(" ")[1];

    // 2. verify signature + expiry
    const decoded = jwt.verify(accessToken, process.env.ACCESS_TOKEN_SECRET);

    // 3. session first (cheap reject), found by sid
     const session = await Session.findOne({
      _id: decoded.sid,
      userId: decoded.userId,
      isValid: true, // ← this is the key check, if isValid = false, this is uesr's old refresh token
      expiresAt: { $gt: new Date() },
    });

    if (!session) {
      throw new ApiError(401, "Session expired - please login again");
    }

    // 4. user
    const user = await User.findById(decoded.userId).select("-password");
    if (!user) {
      throw new ApiError(401, "Unauthorized - User no longer exists");
    }

    // 5. throttled lastActive update (at most once a minute)
    if (Date.now() - session.lastActive.getTime() > ACTIVE_UPDATE_MS) {
      await Session.updateOne(
        { _id: session._id },
        { $set: { lastActive: new Date() } },
      );
    }

    // Step 6 — Attach user to request
    req.user = user;
    req.sessionId = session._id;

    next();
  } catch (error) {
    // Handle jwt specific errors
    if (error.name === "TokenExpiredError") {
      return next(new ApiError(401, "Unauthorized - Token expired"));
    }
    if (error.name === "JsonWebTokenError") {
      return next(new ApiError(401, "Unauthorized - Invalid token"));
    }
    next(error);
  }
};
