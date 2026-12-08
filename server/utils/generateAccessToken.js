import jwt from "jsonwebtoken";
import { jwtAccessTokenConfig } from "../config/jwtAccessTokenConfig.js";

export const generateAccessToken = (userId, role, sid) => {
  return jwt.sign({ userId, role, sid }, jwtAccessTokenConfig.secret, {
    expiresIn: jwtAccessTokenConfig.expiresIn,
  });
};
