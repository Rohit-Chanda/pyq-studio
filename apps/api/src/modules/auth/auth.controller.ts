import { NextFunction, Request, Response } from 'express';
import * as authService from './auth.service';

export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.registerUser(req.body);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.loginUser(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function logout(_req: Request, res: Response) {
  return res.status(200).json({ message: 'Logged out successfully' });
}

export async function me(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await authService.getUserProfile(req.user!.id);
    return res.status(200).json({ user });
  } catch (err) {
    return next(err);
  }
}

export async function updateMe(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await authService.updateUserProfile(req.user!.id, req.body.name);
    return res.status(200).json({ user });
  } catch (err) {
    return next(err);
  }
}
