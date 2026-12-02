import jwt from 'jsonwebtoken';
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
dotenv.config();
const prisma = new PrismaClient();


export async function auth(req, res, next) {
  try {
    const header = req.headers.authorization;

    const secretKey = process.env.SECRET_KEY;

    if (!header) {
      return res.status(401).json({
        message: "Token Not Provided",
        status: 400,
        success: false,
      });
    }
    const [bearer, token] = header.split(' ');
    console.log(token);
    console.log(secretKey);
    // Verify the token
    const decoded = jwt.verify(token, secretKey);
    console.log(decoded);
    const user = await prisma.user.findUnique({
      where: {
        id: decoded.userId,
      },
    })
    if (user) {
      req.user = user;
      next();
    }
    else {
      return res.status(403).json({
        message: "Access Forbidden",
        status: 401,
        success: false,
      });
    }
  } catch (error) {
    return res.status(403).json({
      message: "Access forbidden",
      status: 401,
      success: false,
    });

  }

}

export async function optionalAuth(req, res, next) {
  try {
    const header = req.headers.authorization;
    if (!header) {
      req.user = null;
      return next();
    }
    const [bearer, token] = header.split(' ');
    if (!token) {
      req.user = null;
      return next();
    }
    const secretKey = process.env.SECRET_KEY;
    const decoded = jwt.verify(token, secretKey);
    if (decoded && decoded.userId) {
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
      });
      req.user = user || null;
    } else {
      req.user = null;
    }
    next();
  } catch (error) {
    req.user = null;
    next();
  }
}
