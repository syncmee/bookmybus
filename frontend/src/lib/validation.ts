import { z } from "zod";
import { istToday } from "./format";

export const loginSchema = z.object({
  email: z.string().min(1, "Enter your email").email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  fullName: z
    .string().trim()
    .min(2, "Enter your full name")
    .max(80, "Name is too long"),
  email: z.string().min(1, "Enter an email").email("Enter a valid email address"),
  username: z
    .string()
    .regex(/^[a-zA-Z0-9_]{3,40}$/, "Use 3–40 letters, numbers or underscores"),
  password: z
    .string()
    .min(10, "Use at least 10 characters").max(128)
    .regex(/[a-zA-Z]/, "Include at least one letter")
    .regex(/\d/, "Include at least one number"),
});

export type RegisterInput = z.infer<typeof registerSchema>;

const dateRE = /^\d{4}-\d{2}-\d{2}$/;

export const searchSchema = z
  .object({
    fromId: z.string().min(1, "Pick a departure city"),
    toId: z.string().min(1, "Pick a destination city"),
    date: z.string().regex(dateRE, "Pick a travel date"),
  })
  .refine((v) => v.fromId !== v.toId, {
    message: "Departure and destination must differ",
    path: ["toId"],
  })
  .refine((v) => v.date >= istToday(), {
    message: "Travel date cannot be in the past",
    path: ["date"],
  });

export type SearchInput = z.infer<typeof searchSchema>;
