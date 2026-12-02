import express from "express";
import { auth } from "../middlewares/auth.js";
import {
    getStripeButtonStatus,
    paymentThroughStripe,
    paymentThroughStripeForPromoteAsset,
    stripeSuccessPromoteAsset,
    stripeFailedPurchasePlan,
    stripeSuccessAndPurchasePlan,
    stripeWebhook,
    revenueCatWebhook
} from "../controllers/paymentController.js";

export const paymentRouter = express.Router();

// Plan Subscription Checkout
paymentRouter.post('/purchasePlan', auth, paymentThroughStripe);

// Asset Promote Checkout (1 week = $1, 2 weeks = $2, 4 weeks = $3)
paymentRouter.post('/promoteAsset', auth, paymentThroughStripeForPromoteAsset);
paymentRouter.post('/promote-asset', auth, paymentThroughStripeForPromoteAsset);

// Success & Failure Callbacks
paymentRouter.get('/success', stripeSuccessAndPurchasePlan);
paymentRouter.post('/success', stripeSuccessAndPurchasePlan);

paymentRouter.get('/promoteSuccess', stripeSuccessPromoteAsset);
paymentRouter.post('/promoteSuccess', stripeSuccessPromoteAsset);

paymentRouter.get('/failed', stripeFailedPurchasePlan);
paymentRouter.post('/failed', stripeFailedPurchasePlan);

// Stripe calls this directly (server-to-server). Must receive the raw body for signature verification.
paymentRouter.post('/stripewebhook', stripeWebhook);

// RevenueCat calls this directly (server-to-server).
paymentRouter.post('/revenuecatwebhook', revenueCatWebhook);

paymentRouter.get("/stripe-button-status", getStripeButtonStatus);
