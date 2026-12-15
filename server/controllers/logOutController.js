import { Session } from "../models/session.model.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { logActivity } from "../utils/logActivity.js";

export const logOutController = async (req, res, next) => {
  try {
    await Session.updateOne(
      { _id: req.sessionId, userId: req.user._id },
      {
        $set: {
          isValid: false,
          revokedAt: new Date(),
          revokedReason: "logout",
        },
      },
    );

    await logActivity({
      userId: req.user._id,
      action: "logout",
      status: "success",
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });

    // clear refresh token cookie
    res.clearCookie("refreshToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
    });

    return res.status(200).json(
      new ApiResponse(200, "Logout successful", {
        username: req.user.username,
      }),
    );
  } catch (error) {
    return next(error);
  }
};
