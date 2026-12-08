import jwt from "jsonwebtoken";
import { jwtRefreshConfig } from "../config/jwtRefreshConfig.js";

export const generateRefreshToken = (userId, sid) => {
  return jwt.sign({ userId, sid }, jwtRefreshConfig.secret, {
    expiresIn: jwtRefreshConfig.expiresIn,
  });
};
