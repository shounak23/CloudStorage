import { Session } from "../models/session.model.js";
import jwt from "jsonwebtoken";
import cookieParser from "cookie-parser";
import { ApiError } from "../utils/apiError.js";
import { generateRefreshToken } from "../utils/generateRefreshToken.js";
import { generateAccessToken } from "../utils/generateAccessToken.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { User } from "../models/user.model.js";
import { hashToken } from "../utils/hashToken.js";

const GRACE_MS = (Number(process.env.REFRESH_GRACE_SECONDS) || 20) * 1000;
const SESSION_MS = process.env.SESSION_MS * 24 * 60 * 60 * 1000;

export const refreshTokenController = async (req, res, next) => {
  try {
    const refreshToken = req.cookies.refreshToken;

    if (!refreshToken) {
      throw new ApiError(401, "Unauthorized - No refresh token");
    }

    // 1. verify signature + expiry
    const decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET);

    // 2. find this device's session
    const session = await Session.findOne({
      _id: decoded.sid,
      userId: decoded.userId,
      isValid: true,
      expiresAt: { $gt: new Date() },
    });
    if (!session) {
      throw new ApiError(401, "Unauthorized - No session found");
    }

    // 3. compare token hash: current, or previous within the grace window
    const incomingHash = hashToken(refreshToken);
    const isCurrent = incomingHash === session.refreshTokenHash;
    const isPrevInGrace =
      incomingHash === session.prevRefreshTokenHash &&
      session.rotatedAt &&
      Date.now() - session.rotatedAt.getTime() <= GRACE_MS;

    if (!isCurrent && !isPrevInGrace) {
      // old token used after the grace window: possible theft
      await Session.updateOne(
        { _id: session._id },
        {
          $set: {
            isValid: false,
            revokedAt: new Date(),
            revokedReason: "reuse_detected",
          },
        },
      );
      throw new ApiError(401, "Unauthorized - Invalid refresh token");
    }

    // 4. load user
    const userDetails = await User.findById(decoded.userId).select("-password");
    if (!userDetails) throw new ApiError(401, "User not found");

    // 5. new tokens (same sid)
    const newAccessToken = generateAccessToken(
      userDetails._id,
      userDetails.role,
      session._id,
    );
    const newRefreshToken = generateRefreshToken(userDetails._id, session._id);

    // 6. rotate on THIS session only
    // in the grace case keep the existing hashes, so the first tab's
    // new token stays valid

    if (isCurrent) {
      await Session.updateOne(
        { _id: session._id },
        {
          $set: {
            prevRefreshTokenHash: session.refreshTokenHash,
            refreshTokenHash: hashToken(newRefreshToken),
            rotatedAt: new Date(),
            lastActive: new Date(),
            expiresAt: new Date(Date.now() + SESSION_MS),
          },
        },
      );
    }

    res.cookie("refreshToken", isCurrent ? newRefreshToken : refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: SESSION_MS,
    });

    return res.status(200).json(
      new ApiResponse(200, "Token refreshed", {
        accessToken: newAccessToken,
        user: {
          id: userDetails._id,
          email: userDetails.email,
          username: userDetails.username,
          role: userDetails.role,
        },
      }),
    );
  } catch (error) {
    if (
      error.name === "TokenExpiredError" ||
      error.name === "JsonWebTokenError"
    ) {
      return next(new ApiError(401, "Unauthorized - Invalid refresh token"));
    }
    next(error);
  }
};
