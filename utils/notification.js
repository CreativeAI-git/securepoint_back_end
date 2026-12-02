// sendNotification.js
import admin from './firebaseAdmin.js';
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

/**
 * Helper to sanitize custom data payload for FCM HTTP v1.
 * FCM HTTP v1 strictly requires all data values to be strings.
 */
export function sanitizeFcmData(data = {}) {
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
 * Build standard multi-platform FCM payload (Android + iOS)
 */
export function buildFcmMessage({ token, title, body, data = {} }) {
    const stringTitle = String(title || '');
    const stringBody = String(body || '');

    return {
        token: String(token).trim(),
        notification: {
            title: stringTitle,
            body: stringBody,
        },
        data: sanitizeFcmData(data),
        android: {
            priority: 'high',
            notification: {
                channelId: 'club_loyalty_channel_id',
                sound: 'default',
                defaultSound: true,
                defaultVibrateTimings: true,
            },
        },
        apns: {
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
        },
    };
}

export async function sendNotificationRelateToPromoteAsset(params) {
    try {
        let userSetting = await prisma.userSetting.findFirst({
            where: { userId: params.toUserId }
        });
        if (!userSetting) {
            try {
                userSetting = await prisma.userSetting.create({
                    data: { userId: params.toUserId }
                });
            } catch (e) {
                // Ignore duplicate creation error
            }
        }

        // Default to true if null or undefined
        if (userSetting && userSetting.featurePlanNotification === false) {
            console.log(`[FCM] User ${params.toUserId} has disabled feature plan notifications`);
            return;
        }

        if (!params.token || typeof params.token !== 'string' || !params.token.trim()) {
            console.log(`[FCM] User ${params.toUserId} does not have a valid FCM token`);
            return;
        }

        const message = buildFcmMessage({
            token: params.token,
            title: params.title || 'SecurPoint Notification',
            body: params.body || '',
            data: {
                ...(params.data || {}),
                type: 'feature_plan'
            }
        });

        const response = await admin.messaging().send(message);
        console.log('[FCM] Successfully sent promote asset notification. MessageId:', response);
        return response;
    } catch (error) {
        console.error('[FCM] Error sending promote asset notification:', error);
    }
}

export async function sendNotificationRelateToExpirePlan(params) {
    try {
        let userSetting = await prisma.userSetting.findFirst({
            where: { userId: params.toUserId }
        });
        if (!userSetting) {
            try {
                userSetting = await prisma.userSetting.create({
                    data: { userId: params.toUserId }
                });
            } catch (e) {
                // Ignore duplicate creation error
            }
        }

        // Default to true if null or undefined
        if (userSetting && userSetting.securePointPlanNotification === false) {
            console.log(`[FCM] User ${params.toUserId} has disabled plan expiration notifications`);
            return;
        }

        if (!params.token || typeof params.token !== 'string' || !params.token.trim()) {
            console.log(`[FCM] User ${params.toUserId} does not have a valid FCM token`);
            return;
        }

        const message = buildFcmMessage({
            token: params.token,
            title: params.title || 'Plan Expiration Alert',
            body: params.body || '',
            data: {
                ...(params.data || {}),
                type: 'expire_plan'
            }
        });

        const response = await admin.messaging().send(message);
        console.log('[FCM] Successfully sent expire plan notification. MessageId:', response);
        return response;
    } catch (error) {
        console.error('[FCM] Error sending expire plan notification:', error);
    }
}

export async function sendNotificationRelateToMessage(params) {
    try {
        let userSetting = await prisma.userSetting.findFirst({
            where: { userId: params.toUserId }
        });
        if (!userSetting) {
            try {
                userSetting = await prisma.userSetting.create({
                    data: { userId: params.toUserId }
                });
            } catch (e) {
                // Ignore duplicate creation error
            }
        }

        // Default to true if null or undefined; block only if explicitly false
        if (userSetting && userSetting.chatNotification === false) {
            console.log(`[FCM] User ${params.toUserId} has disabled Chat notifications`);
            return;
        }

        if (!params.token || typeof params.token !== 'string' || !params.token.trim()) {
            console.log(`[FCM] User ${params.toUserId} does not have a valid FCM token`);
            return;
        }

        const message = buildFcmMessage({
            token: params.token,
            title: params.title || 'Chat notification',
            body: `${params.body || ''}`,
            data: {
                chatId: String(params.chatId || ''),
                chat_id: String(params.chatId || ''),
                type: 'chat',
                ...(params.data ? sanitizeFcmData(params.data) : {})
            }
        });

        const response = await admin.messaging().send(message);
        console.log('[FCM] Successfully sent chat notification. MessageId:', response);
        return response;
    } catch (error) {
        console.error('[FCM] Error sending chat notification:', error);
    }
}

export async function createNotification(params) {
    try {
        const { byUserId, toUserId, content, type, data } = params;
        const notification = await prisma.notification.create({
            data: {
                byUserId: byUserId,
                toUserId: toUserId,
                content: content,
                type: type,
                data: data
            }
        });
        console.log("[Notification] Created successfully in DB:", notification.id);
        return notification;
    } catch (error) {
        console.error("[Notification] Error creating notification in DB:", error);
        throw error;
    }
}

export async function createNormalNotificationForUser(params) {
    try {
        const data = {
            toUserId: params.toUserId,
            byAdminId: params.byAdminId,
            data: params.data,
            title: params.title,
            content: params.content,
            type: params.type
        };
        const notification = await prisma.notification.create({
            data: data
        });
        return notification;
    } catch (error) {
        console.error("[Notification] Error createNormalNotificationForUser:", error);
    }
}

export async function sendNotificationRelateToAppToUser(params) {
    try {
        if (!params.token || typeof params.token !== 'string' || !params.token.trim()) {
            console.log("[FCM] User does not have a valid FCM token");
            return;
        }

        const message = buildFcmMessage({
            token: params.token,
            title: params.title || 'SecurPoint Notification',
            body: params.body || '',
            data: {
                type: String(params.type || 'general'),
                ...(params.data ? sanitizeFcmData(params.data) : {})
            }
        });

        const response = await admin.messaging().send(message);
        console.log('[FCM] Successfully sent AppToUser message. MessageId:', response);
        return response;
    } catch (error) {
        console.error('[FCM] Error sending AppToUser notification:', error);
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
            type: params.type
        };
        const notification = await prisma.adminNotification.create({
            data: data
        });
        return notification;
    } catch (error) {
        console.error("[Notification] Error createNormalNotificationForAdmin:", error);
    }
}

export async function sendNotificationRelateToAppToAdmin(params) {
    try {
        if (!params.token || typeof params.token !== 'string' || !params.token.trim()) {
            console.log("[FCM] Admin does not have a valid FCM token");
            return;
        }

        const message = buildFcmMessage({
            token: params.token,
            title: params.title || 'SecurPoint Admin Notification',
            body: params.body || '',
            data: {
                type: String(params.type || 'admin_alert'),
                ...(params.data ? sanitizeFcmData(params.data) : {})
            }
        });

        const response = await admin.messaging().send(message);
        console.log('[FCM] Successfully sent AppToAdmin message. MessageId:', response);
        return response;
    } catch (error) {
        console.error('[FCM] Error sending AppToAdmin notification:', error);
    }
}
