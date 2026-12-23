import 'dotenv/config';
import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

const COMMISSION_RATE = 0.15;

// Schema validation for authoritative server-side pricing quotes
const QuoteRequestSchema = z.object({
  items: z
    .array(
      z.object({
        listingId: z.string().min(1).max(128),
        title: z.string().min(1).max(120),
        unitOriginalPrice: z.number().positive().max(50000),
        unitDiscountPrice: z.number().nonnegative().max(50000),
        quantity: z.number().int().min(1).max(10),
      })
    )
    .min(1)
    .max(20),
});

const SmartDiscountSchema = z.object({
  originalPrice: z.number().positive().max(50000),
  quantityLeft: z.number().int().min(0).max(500),
  minutesRemaining: z.number().min(0).max(1440),
  pastOrderCount: z.number().int().min(0).max(10000).optional(),
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'foodloop-api' });
});

// Authoritative price, savings, and 15% commission split calculation
app.post('/api/pricing/quote', (req: Request, res: Response) => {
  const parsed = QuoteRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cart payload', details: parsed.error.flatten() });
    return;
  }

  let subtotalOriginal = 0;
  let totalAmount = 0;

  const lineItems = parsed.data.items.map((item) => {
    if (item.unitDiscountPrice > item.unitOriginalPrice) {
      return null;
    }
    const lineOriginal = Math.round(item.unitOriginalPrice * item.quantity * 100) / 100;
    const lineTotal = Math.round(item.unitDiscountPrice * item.quantity * 100) / 100;
    const lineSaved = Math.round((lineOriginal - lineTotal) * 100) / 100;
    const commissionAmount = Math.round(lineTotal * COMMISSION_RATE * 100) / 100;
    const restaurantShare = Math.round((lineTotal - commissionAmount) * 100) / 100;

    subtotalOriginal += lineOriginal;
    totalAmount += lineTotal;

    return {
      listingId: item.listingId,
      quantity: item.quantity,
      lineOriginal,
      lineTotal,
      lineSaved,
      commissionAmount,
      restaurantShare,
    };
  });

  if (lineItems.some((item) => item === null)) {
    res.status(400).json({ error: 'Discount price cannot exceed original price.' });
    return;
  }

  const savedAmount = Math.round((subtotalOriginal - totalAmount) * 100) / 100;
  const commissionAmount = Math.round(totalAmount * COMMISSION_RATE * 100) / 100;
  const restaurantShare = Math.round((totalAmount - commissionAmount) * 100) / 100;

  res.json({
    currency: 'INR',
    commissionRate: COMMISSION_RATE,
    subtotalOriginal: Math.round(subtotalOriginal * 100) / 100,
    totalAmount: Math.round(totalAmount * 100) / 100,
    savedAmount,
    commissionAmount,
    restaurantShare,
    lineItems,
    isServerComputed: true,
  });
});

// Rule-based smart discount & demand prediction (Estimate)
// Ready to be replaced with a Python + Scikit-learn microservice later
app.post('/api/smart/discount', (req: Request, res: Response) => {
  const parsed = SmartDiscountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid estimate inputs' });
    return;
  }

  const { originalPrice, quantityLeft, minutesRemaining, pastOrderCount = 0 } = parsed.data;
  let pct = 35;
  const reasons: string[] = [];

  if (minutesRemaining <= 45) {
    pct += 25;
    reasons.push('closing in under 45 minutes');
  } else if (minutesRemaining <= 90) {
    pct += 15;
    reasons.push('closing in under 90 minutes');
  } else if (minutesRemaining <= 180) {
    pct += 5;
    reasons.push('pickup window approaching');
  }

  if (quantityLeft >= 10) {
    pct += 12;
    reasons.push('high remaining surplus');
  } else if (quantityLeft >= 6) {
    pct += 6;
    reasons.push('moderate surplus');
  } else if (quantityLeft <= 2) {
    pct -= 8;
    reasons.push('scarce final portions');
  }

  if (pastOrderCount >= 6) {
    pct -= 5;
    reasons.push('high historical demand');
  } else if (pastOrderCount <= 1) {
    pct += 5;
    reasons.push('slower recent order rate');
  }

  pct = Math.max(20, Math.min(75, Math.round(pct)));
  const suggestedPrice = Math.max(20, Math.round(originalPrice * (1 - pct / 100)));
  const demandScore = Math.max(
    18,
    Math.min(96, Math.round(45 + pastOrderCount * 8 + (minutesRemaining <= 60 ? 14 : 0) - quantityLeft * 2))
  );
  const demandLevel = demandScore >= 72 ? 'High' : demandScore >= 46 ? 'Moderate' : 'Low';

  res.json({
    estimateOnly: true,
    model: 'rule-engine-v1 (replaceable with Scikit-learn)',
    recommendedDiscountPct: pct,
    suggestedPrice,
    demandLevel,
    demandScore,
    rationale: reasons.length
      ? `Estimate derived from ${reasons.join(', ')}.`
      : 'Estimate derived from current stock and pickup window.',
  });
});

// -----------------------------------------------------------------
// Admin Security Alert Email Dispatch (Unauthorized access attempts)
// -----------------------------------------------------------------
const DEFAULT_ADMIN_ALERT_EMAIL = 'anandhi.241801019@gmail.com';

const AdminAlertSchema = z.object({
  attemptedEmail: z.string().email().max(200),
  attemptedName: z.string().max(120).optional(),
  portal: z.enum(['admin', 'restaurant', 'customer']).default('admin'),
  reason: z.string().min(3).max(300),
});

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const recipient = (process.env.ADMIN_ALERT_EMAIL || DEFAULT_ADMIN_ALERT_EMAIL).trim();
  return {
    configured: Boolean(host && user && pass),
    host,
    port: Number.isFinite(port) && port > 0 ? port : 587,
    user,
    pass,
    recipient,
  };
}

// Simple in-memory rate limit: max 5 alerts per attempted email every 5 minutes
const alertThrottle = new Map<string, number[]>();

app.get('/api/security/alert-config', (_req: Request, res: Response) => {
  const smtp = getSmtpConfig();
  const [localPart, domain] = smtp.recipient.split('@');
  const masked =
    localPart && domain
      ? `${localPart.slice(0, 3)}***@${domain}`
      : 'configured-admin-email';
  res.json({
    emailAlertsConfigured: smtp.configured,
    recipientMasked: masked,
  });
});

app.post('/api/security/admin-alert', async (req: Request, res: Response) => {
  const parsed = AdminAlertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid security alert payload.' });
    return;
  }

  const { attemptedEmail, attemptedName = 'Unknown User', portal, reason } = parsed.data;
  const key = attemptedEmail.toLowerCase();
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const recent = (alertThrottle.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= 5) {
    res.status(429).json({
      delivered: false,
      mode: 'rate_limited',
      message: 'Alert rate limit reached for this account.',
    });
    return;
  }
  recent.push(now);
  alertThrottle.set(key, recent);

  const smtp = getSmtpConfig();
  const timestamp = new Date().toISOString();

  console.warn(
    `[SECURITY ALERT] Blocked ${portal} portal access attempt by ${attemptedEmail} at ${timestamp}: ${reason}`
  );

  if (!smtp.configured) {
    res.json({
      delivered: false,
      mode: 'pending_smtp',
      message:
        'Attempt logged in Admin Security Alerts. Configure SMTP_HOST, SMTP_USER, and SMTP_PASS in server secrets to enable live email delivery.',
    });
    return;
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465,
      auth: {
        user: smtp.user,
        pass: smtp.pass,
      },
    });

    const safeName = escapeHtml(attemptedName);
    const safeEmail = escapeHtml(attemptedEmail);
    const safePortal = escapeHtml(portal);
    const safeReason = escapeHtml(reason);

    await transporter.sendMail({
      from: `"FoodLoop Security" <${smtp.user}>`,
      to: smtp.recipient,
      subject: `[FoodLoop Security] Unauthorized ${portal.toUpperCase()} Portal Access Attempt`,
      text: [
        'FoodLoop Security Alert',
        '',
        `An unauthorized attempt to access the ${portal} portal was blocked.`,
        `Account Name: ${attemptedName}`,
        `Account Email: ${attemptedEmail}`,
        `Reason: ${reason}`,
        `Time (UTC): ${timestamp}`,
        '',
        'No data was exposed. Review full details in the FoodLoop Admin Security Alerts tab.',
      ].join('\n'),
      html: `
        <div style="font-family:system-ui,sans-serif;max-width:520px;padding:24px;border:1px solid #e5e7eb;color:#141715;">
          <h2 style="margin:0 0 8px;color:#991B1B;">FoodLoop Security Alert</h2>
          <p style="margin:0 0 16px;font-size:14px;">An unauthorized attempt to open the <strong>${safePortal.toUpperCase()}</strong> portal was blocked.</p>
          <table style="width:100%;font-size:13px;border-collapse:collapse;">
            <tr><td style="padding:6px 0;color:#575C58;">Name</td><td style="padding:6px 0;font-weight:600;">${safeName}</td></tr>
            <tr><td style="padding:6px 0;color:#575C58;">Email</td><td style="padding:6px 0;font-weight:600;">${safeEmail}</td></tr>
            <tr><td style="padding:6px 0;color:#575C58;">Reason</td><td style="padding:6px 0;">${safeReason}</td></tr>
            <tr><td style="padding:6px 0;color:#575C58;">Time (UTC)</td><td style="padding:6px 0;">${escapeHtml(timestamp)}</td></tr>
          </table>
          <p style="margin:16px 0 0;font-size:12px;color:#575C58;">No admin data was exposed. Review this event inside your FoodLoop Admin Security Alerts tab.</p>
        </div>
      `,
    });

    res.json({
      delivered: true,
      mode: 'smtp',
      message: 'Security alert email sent to the administrator.',
    });
  } catch (err) {
    console.error('[SECURITY ALERT] Email delivery failed:', err instanceof Error ? err.message : err);
    res.json({
      delivered: false,
      mode: 'failed',
      message: 'Attempt logged in Admin Security Alerts, but SMTP email delivery failed.',
    });
  }
});

async function start() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`FoodLoop server listening on http://localhost:${port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
