import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true }, //password 123
    // role: { type: String, required: true, default: "user" },
  },
  { timestamps: true },
);
export const User = mongoose.model("User", userSchema);
