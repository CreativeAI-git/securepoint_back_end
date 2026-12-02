import { PrismaClient } from "@prisma/client";
import path from 'path'
import dotenv from "dotenv";
import nodemailer from 'nodemailer';
import { fileURLToPath } from 'url';
import hbs from "nodemailer-express-handlebars";
dotenv.config();
const prisma = new PrismaClient();
const baseurl = process.env.BASE_URL;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const port = Number(process.env.SMTP_PORT) || 587;
var transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "send.one.com",
    port: port,
    secure: port === 465,
    auth: {
        user: process.env.SMTP_USER || process.env.EMAIL_USER,
        pass: process.env.SMTP_PASS || process.env.EMAIL_PASS,
    },
    tls: {
        rejectUnauthorized: false
    }
});

const handlebarOptions = {
    viewEngine: {
        partialsDir: path.resolve(__dirname, "../view/"),
        defaultLayout: false,
    },
    viewPath: path.resolve(__dirname, "../view/"),
};

transporter.use("compile", hbs(handlebarOptions));

export async function sendNotificationEmail(mailOptions) {
    if (!mailOptions.from) {
        mailOptions.from = process.env.SMTP_FROM || '"SecurPoint" <no-reply@securpoint.co.uk>';
    }
    return transporter.sendMail(mailOptions, async function (error, info) {
        if (error) {
            console.log("error", error)
        } else {
            console.log("success")
        }
    });
};