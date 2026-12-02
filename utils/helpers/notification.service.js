import admin from '../firebaseAdmin.js';
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();
import path from "path";
import dotenv from "dotenv";
import nodemailer from "nodemailer";
import { fileURLToPath } from "url";
import hbs from "nodemailer-express-handlebars";

dotenv.config();

/**
 * Sanitize custom data object for FCM HTTP v1.
 * FCM HTTP v1 strictly requires all data values to be strings.
 */
function sanitizeFcmData(data = {}) {
  let rawObj = {};
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data);
      if (typeof parsed === 'object' && parsed !== null) {
        rawObj = parsed;
      } else {
        rawObj = { message: String(parsed) };
      }
    } catch {
      rawObj = { value: String(data) };
    }
  } else if (data && typeof data === 'object') {
    rawObj = data;
  }

  const sanitized = {};
  for (const [key, value] of Object.entries(rawObj)) {
    if (value !== undefined && value !== null) {
      sanitized[key] = typeof value === 'object' ? JSON.stringify(value) : String(value);
    }
  }
  return sanitized;
}

/**
 * Send Notification (Database + FCM HTTP v1)
 * @param {number|number[]} toUserIds - Single or array of user IDs
 * @param {string} title - Notification title
 * @param {string} content - Notification body/content
 * @param {object|string} data - Custom payload
 * @param {boolean} sendFCM - Whether to send FCM push notification (default: true)
 */
export const sendNotification = async ({
  toUserIds,
  toUserId,
  title,
  content,
  data = {},
  byUserId = null,
  byAdminId = null,
  type = null,
  sendFCM = true,
}) => {
  try {
    const rawIds = toUserIds !== undefined ? toUserIds : toUserId;
    const ids = (Array.isArray(rawIds) ? rawIds : [rawIds])
      .map(id => parseInt(id))
      .filter(id => !isNaN(id) && id > 0);

    if (ids.length === 0) {
      console.warn('[NotificationService] No valid recipient user IDs provided.');
      return { success: false, message: 'No valid user IDs' };
    }

    // 1. Insert notifications in DB
    await prisma.notification.createMany({
      data: ids.map(id => ({
        toUserId: id,
        title,
        content,
        data,
        byUserId,
        byAdminId,
        type,
      })),
    });

    // 2. Optionally send FCM push notification
    if (sendFCM) {
      const users = await prisma.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, fcm_token: true },
      });

      const tokens = users
        .map(u => u.fcm_token)
        .filter(t => typeof t === 'string' && t.trim().length > 0);

      if (tokens.length === 0) {
        console.log('[FCM] No valid FCM tokens found for recipients:', ids);
      } else {
        const sanitizedData = sanitizeFcmData(data);
        if (type && !sanitizedData.type) {
          sanitizedData.type = String(type);
        }

        const stringTitle = String(title || '');
        const stringBody = String(content || '');

        const androidConfig = {
          priority: 'high',
          notification: {
            channelId: 'club_loyalty_channel_id',
            sound: 'default',
            defaultSound: true,
            defaultVibrateTimings: true,
          },
        };

        const apnsConfig = {
          headers: {
            'apns-priority': '10',
            'apns-push-type': 'alert',
          },
          payload: {
            aps: {
              alert: {
                title: stringTitle,
                body: stringBody,
              },
              sound: 'default',
              badge: 1,
              'content-available': 1,
            },
          },
        };

        if (tokens.length === 1) {
          try {
            const singleMessage = {
              token: tokens[0].trim(),
              notification: {
                title: String(title || ''),
                body: String(content || ''),
              },
              data: sanitizedData,
              android: androidConfig,
              apns: apnsConfig,
            };
            const response = await admin.messaging().send(singleMessage);
            console.log('[FCM] Successfully sent single message. MessageId:', response);
          } catch (fcmErr) {
            console.error('[FCM] Error sending single FCM message:', fcmErr);
          }
        } else {
          try {
            const multicastMessage = {
              tokens: tokens.map(t => t.trim()),
              notification: {
                title: String(title || ''),
                body: String(content || ''),
              },
              data: sanitizedData,
              android: androidConfig,
              apns: apnsConfig,
            };
            const response = await admin.messaging().sendEachForMulticast(multicastMessage);
            console.log(`[FCM] Multicast sent. Success: ${response.successCount}, Failure: ${response.failureCount}`);
            if (response.failureCount > 0) {
              response.responses.forEach((resp, idx) => {
                if (!resp.success) {
                  console.error(`[FCM] Failed for token index ${idx}:`, resp.error);
                }
              });
            }
          } catch (fcmErr) {
            console.error('[FCM] Error sending multicast FCM message:', fcmErr);
          }
        }
      }
    }

    return { success: true };
  } catch (error) {
    console.error("[NotificationService] Notification Error:", error);
    return { success: false, error: error.message };
  }
};

export async function createNormalNotificationForUser(params) {
  try {
    const data = {
      toUserId: params.toUserId,
      byAdminId: params.byAdminId,
      data: params.data,
      title: params.title,
      content: params.content,
      type: params.type,
    };
    const notification = await prisma.notification.create({
      data: data,
    });
    return notification;
  } catch (error) {
    console.error("[NotificationService] Error createNormalNotificationForUser:", error);
  }
}

export async function createNormalNotificationForAdmin(params) {
  try {
    const data = {
      toAdminId: params.toAdminId,
      byUserId: params.byUserId,
      data: params.data,
      title: params.title,
      content: params.content,
      type: params.type,
    };
    const notification = await prisma.adminNotification.create({
      data: data,
    });
    console.log('[NotificationService] Admin notification inserted successfully');
    return notification;
  } catch (error) {
    console.error("[NotificationService] Error createNormalNotificationForAdmin:", error);
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Setup transporter
const port = Number(process.env.SMTP_PORT) || 587;
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: port,
  secure: port === 465, // true for 465 (SSL), false for 587 (STARTTLS)
  auth: {
    user: process.env.SMTP_USER || "secur.point26@gmail.com",
    pass: process.env.SMTP_PASS || "mvvx nquc zkll wdwi",
  },
  tls: {
    rejectUnauthorized: false,
  },
});

// Handlebars config
const handlebarOptions = {
  viewEngine: {
    extname: ".handlebars",
    partialsDir: path.resolve(__dirname, "../../view/"),
    defaultLayout: false,
  },
  viewPath: path.resolve(__dirname, "../../view/"),
  extName: ".handlebars",
};

// Attach hbs to transporter
transporter.use("compile", hbs(handlebarOptions));

/**
 * Send an email with Handlebars template
 * @param {Object} options
 * @param {string} options.to - Recipient email
 * @param {string} options.subject - Email subject
 * @param {string} options.template - Template filename (without extension)
 * @param {Object} options.context - Dynamic data for Handlebars
 */
export async function sendNotificationEmail({ to, subject, template = "mail_template", context }) {
  try {
    const mailOptions = {
      from: process.env.SMTP_FROM || `"SecurPoint" <noreply@securpoint.co.uk>`,
      to,
      subject,
      template,
      context: { ...context, logo: process.env.LOGO_URL || "https://securpoint.co.uk:4000/mainLogo.png" },
    };

    const info = await transporter.sendMail(mailOptions);
    console.log(" Email sent:", info.messageId);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error(" Error sending email:", error);
    throw error;
  }
}
