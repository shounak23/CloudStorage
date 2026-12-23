import jwt from "jsonwebtoken";
import { User } from "../models/user.model.js";
import bcrypt from "bcrypt";
import { ApiResponse } from "../utils/apiResponse.js";
import { ApiError } from "../utils/apiError.js";
import { generateRefreshToken } from "../utils/generateRefreshToken.js";
import { generateAccessToken } from "../utils/generateAccessToken.js";
import { Session } from "../models/session.model.js";
import { logActivity } from "../utils/logActivity.js";
import { hashToken } from "../utils/hashToken.js";
import { getDeviceName } from "../utils/getDeviceName.js";

export const loginController = async (req, res, next) => {
  try {
    // 1. check email and password
    const { email, password } = req.body;

    if (!email || !password) throw new ApiError(400, "All fields are required");

    const user = await User.findOne({ email });
    if (!user) throw new ApiError(401, "Invalid credentials");

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) throw new ApiError(401, "Invalid credentials");

    // 2. same browser check: remove the session of an old cookie
    const oldRefreshToken = req.cookies.refreshToken;

    if (oldRefreshToken) {
      try {
        // just decode the refresh token
        const decodedOldRefreshToken = jwt.verify(
          oldRefreshToken,
          process.env.REFRESH_TOKEN_SECRET,
          { ignoreExpiration: true },
        );
        //jwt.decode(oldRefreshToken);
        if (decodedOldRefreshToken?.userId && decodedOldRefreshToken?.sid) {
          // delete the old session of whoever owned this browser
          await Session.updateOne(
            {
              _id: decodedOldRefreshToken.sid,
              userId: decodedOldRefreshToken.userId,
            },
            {
              $set: {
                isValid: false,
                revokedAt: new Date(),
                revokedReason: "replaced",
              },
            },
          );
        }
      } catch (error) {
        // bad cookie must never fail the login
      }
    }

    // 3. count this user's active sessions

    const activeFilter = {
      userId: user._id,
      isValid: true,
      expiresAt: { $gt: new Date() },
    };

    const activeLogInCount = await Session.countDocuments(activeFilter);

    if (process.env.MULTIDEVICE_LOGIN != 1) {
      // single device mode
      if (activeLogInCount >= 1) {
        throw new ApiError(403, "Already logged in from another device");
      }
    } else if (activeLogInCount >= 5) {
      // multi device mode: remove the oldest session to make room
      const oldest = await Session.findOne(activeFilter).sort({
        lastActive: 1,
      });
      if (oldest) {
        await Session.deleteOne({ _id: oldest._id });
      }
    }

    // 4. create session (id exists before saving)
    // Save session in DB  ← this is the new step
    const sessionDetails = new Session({
      userId: user._id,
      deviceName: getDeviceName(req.headers["user-agent"]),
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });

    // 5. generate tokens with the session id
    // generate access token
    const accessToken = generateAccessToken(
      user._id,
      user.role,
      sessionDetails._id,
    );
    // Generate JWT token - refresh
    const refreshToken = generateRefreshToken(user._id, sessionDetails._id);

    sessionDetails.refreshTokenHash = hashToken(refreshToken);
    await sessionDetails.save();

    // 6. cookie
    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: process.env.REFRESH_DAYS * 24 * 60 * 60 * 1000, // days in milliseconds
    });

    // ✅ log successful login before sending response
    await logActivity({
      userId: user._id,
      action: "login",
      status: "success",
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });

    return res.status(200).json(
      new ApiResponse(200, "Login successful", {
        id: user._id,
        email: user.email,
        username: user.username,
        role: user.role,
        accessToken,
      }),
    );
  } catch (error) {
    // ✅ log failed login in catch
    if (error.statusCode === 401) {
      await logActivity({
        userId: null, // user may not exist
        action: "failed_login",
        status: "failed",
        ip: req.ip,
        userAgent: req.headers["user-agent"],
        details: error.message,
      });
    }
    next(error);
  }
};
