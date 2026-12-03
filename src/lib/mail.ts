import nodemailer from "nodemailer";

const CLUB_NAME = "Les Éternels";

function absUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  const base = (process.env.NEXTAUTH_URL ?? "").replace(/\/$/, "");
  return base ? `${base}${url}` : null;
}

function coverHtmlFor(coverImage: string | null | undefined): string {
  const src = absUrl(coverImage);
  if (!src) return "";
  return `<img src="${src}" alt="" style="width:100%;max-height:200px;object-fit:cover;border-radius:8px;margin-bottom:20px;" />`;
}

function getTransporter() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) return null;

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
}

function wrapHtml(title: string, bodyHtml: string) {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #1e1e1e;">
      <h2 style="color: #2d2d2d;">${title}</h2>
      ${bodyHtml}
      <p style="margin-top: 32px; font-size: 12px; color: #888;">
        ${CLUB_NAME} — cet email est envoyé automatiquement, merci de ne pas y répondre.
      </p>
    </div>
  `;
}

const BLOCKED_EMAILS = ["admin@les-eternels.fr"];

export async function sendMail(to: string, subject: string, html: string, options?: { replyTo?: string }) {
  if (BLOCKED_EMAILS.includes(to.toLowerCase().trim())) {
    console.warn(`[mail] Adresse bloquée, email à ${to} non envoyé : "${subject}"`);
    return;
  }

  const transporter = getTransporter();
  if (!transporter) {
    console.warn(`[mail] Configuration SMTP absente, email à ${to} non envoyé : "${subject}"`);
    return;
  }

  const from = process.env.SMTP_FROM || process.env.SMTP_USER;

  try {
    await transporter.sendMail({ from, to, subject, html, ...(options?.replyTo ? { replyTo: options.replyTo } : {}) });
  } catch (err) {
    console.error(`[mail] Échec d'envoi à ${to} ("${subject}") :`, err);
  }
}

export async function sendNewEventRegistrationToAdmin(params: {
  memberName: string;
  memberEmail: string;
  eventTitle: string;
  startsAt: Date;
  location: string;
  wantsMeal: boolean;
  mealPrice: number;
  participationFee: number;
  equipment: { name: string; rentalCost: number; quantity: number }[];
  coverImage?: string | null;
  eventUrl?: string;
}) {
  const adminEmail = process.env.ADMIN_EMAIL || process.env.SMTP_FROM;
  if (!adminEmail) return;

  const { memberName, memberEmail, eventTitle, startsAt, location, wantsMeal, mealPrice, participationFee, equipment, coverImage, eventUrl } = params;

  const dateStr = startsAt.toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;

  const coverHtml = coverHtmlFor(coverImage);

  const prestations: string[] = [];
  if (wantsMeal) prestations.push(`Repas — ${mealPrice}€`);
  if (participationFee > 0) prestations.push(`Participation invité — ${participationFee / 100}€`);
  for (const eq of equipment) {
    const qty = eq.quantity > 1 ? `${eq.quantity}× ` : "";
    prestations.push(`Location ${qty}${eq.name} — ${eq.rentalCost * eq.quantity}€`);
  }
  const prestationsHtml = prestations.length > 0
    ? `<ul style="margin:8px 0;padding-left:20px;">${prestations.map((p) => `<li>${p}</li>`).join("")}</ul>`
    : `<p style="color:#888;">Aucune prestation supplémentaire.</p>`;

  const eventLinkHtml = eventUrl
    ? `<p style="margin-top:16px;"><a href="${eventUrl}" style="color:#6366f1;">Voir l'événement →</a></p>`
    : "";

  const html = wrapHtml(
    "Nouvelle inscription à un événement",
    `
      ${coverHtml}
      <p>Un membre vient de s'inscrire à un événement. Son inscription est <strong>en attente de validation</strong>.</p>
      <table style="border-collapse: collapse; width: 100%; margin-top: 12px;">
        <tr><td style="padding: 6px 12px; font-weight: bold; color: #555;">Membre</td><td style="padding: 6px 12px;">${memberName} (${memberEmail})</td></tr>
        <tr style="background:#f9f9f9"><td style="padding: 6px 12px; font-weight: bold; color: #555;">Événement</td><td style="padding: 6px 12px;">${eventTitle}</td></tr>
        <tr><td style="padding: 6px 12px; font-weight: bold; color: #555;">Date</td><td style="padding: 6px 12px;">${dateStr}</td></tr>
        <tr style="background:#f9f9f9"><td style="padding: 6px 12px; font-weight: bold; color: #555;">Lieu</td><td style="padding: 6px 12px;"><a href="${mapsUrl}" style="color:#6366f1;">${location}</a></td></tr>
      </table>
      <p style="margin-top: 16px; font-weight: bold; color: #555;">Prestations choisies :</p>
      ${prestationsHtml}
      <p style="margin-top: 16px;">Rendez-vous dans le panneau d'administration pour gérer cette inscription (locations d'équipement à valider le cas échéant).</p>
      ${eventLinkHtml}
    `
  );
  await sendMail(adminEmail, `Nouvelle inscription — ${memberName} à ${eventTitle}`, html);
}

export async function sendNewEventRegistrationToResponsable(params: {
  to: string;
  memberName: string;
  memberEmail: string;
  eventTitle: string;
  startsAt: Date;
  location: string;
  wantsMeal: boolean;
  mealPrice: number;
  participationFee: number;
  equipment: { name: string; rentalCost: number; quantity: number }[];
  coverImage?: string | null;
  eventUrl?: string;
}) {
  const { to, memberName, memberEmail, eventTitle, startsAt, location, wantsMeal, mealPrice, participationFee, equipment, coverImage, eventUrl } = params;

  const dateStr = startsAt.toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
  const coverHtml = coverHtmlFor(coverImage);

  const prestations: string[] = [];
  if (wantsMeal) prestations.push(`Repas — ${mealPrice}€`);
  if (participationFee > 0) prestations.push(`Participation invité — ${participationFee / 100}€`);
  for (const eq of equipment) {
    const qty = eq.quantity > 1 ? `${eq.quantity}× ` : "";
    prestations.push(`Location ${qty}${eq.name} — ${eq.rentalCost * eq.quantity}€`);
  }
  const prestationsHtml = prestations.length > 0
    ? `<ul style="margin:8px 0;padding-left:20px;">${prestations.map((p) => `<li>${p}</li>`).join("")}</ul>`
    : `<p style="color:#888;">Aucune prestation supplémentaire.</p>`;

  const eventLinkHtml = eventUrl
    ? `<p style="margin-top:16px;"><a href="${eventUrl}" style="color:#6366f1;">Voir l'événement →</a></p>`
    : "";

  const html = wrapHtml(
    "Nouvelle inscription à un événement",
    `
      ${coverHtml}
      <p>Un membre s'est inscrit à un événement de votre activité. L'inscription est <strong>en attente de validation</strong>.</p>
      <table style="border-collapse: collapse; width: 100%; margin-top: 12px;">
        <tr><td style="padding: 6px 12px; font-weight: bold; color: #555;">Membre</td><td style="padding: 6px 12px;">${memberName} (${memberEmail})</td></tr>
        <tr style="background:#f9f9f9"><td style="padding: 6px 12px; font-weight: bold; color: #555;">Événement</td><td style="padding: 6px 12px;">${eventTitle}</td></tr>
        <tr><td style="padding: 6px 12px; font-weight: bold; color: #555;">Date</td><td style="padding: 6px 12px;">${dateStr}</td></tr>
        <tr style="background:#f9f9f9"><td style="padding: 6px 12px; font-weight: bold; color: #555;">Lieu</td><td style="padding: 6px 12px;"><a href="${mapsUrl}" style="color:#6366f1;">${location}</a></td></tr>
      </table>
      <p style="margin-top: 16px; font-weight: bold; color: #555;">Prestations choisies :</p>
      ${prestationsHtml}
      ${eventLinkHtml}
    `
  );
  await sendMail(to, `Nouvelle inscription — ${memberName} à ${eventTitle}`, html);
}

export async function sendRegistrationModificationToAdmin(params: {
  memberName: string;
  memberEmail: string;
  eventTitle: string;
  startsAt: Date;
  location: string;
  modificationType: "matériel" | "repas";
  detailsHtml: string;
  eventUrl?: string;
}) {
  const adminEmail = process.env.ADMIN_EMAIL || process.env.SMTP_FROM;
  if (!adminEmail) return;

  const { memberName, memberEmail, eventTitle, startsAt, location, modificationType, detailsHtml, eventUrl } = params;

  const dateStr = startsAt.toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
  const eventLinkHtml = eventUrl
    ? `<p style="margin-top:16px;"><a href="${eventUrl}" style="color:#6366f1;">Voir l'événement →</a></p>`
    : "";

  const html = wrapHtml(
    `Modification d'inscription — ${modificationType}`,
    `
      <p>Le membre <strong>${memberName}</strong> (${memberEmail}) a modifié son inscription à :</p>
      <table style="border-collapse: collapse; width: 100%; margin-top: 12px;">
        <tr><td style="padding: 6px 12px; font-weight: bold; color: #555;">Événement</td><td style="padding: 6px 12px;">${eventTitle}</td></tr>
        <tr style="background:#f9f9f9"><td style="padding: 6px 12px; font-weight: bold; color: #555;">Date</td><td style="padding: 6px 12px;">${dateStr}</td></tr>
        <tr><td style="padding: 6px 12px; font-weight: bold; color: #555;">Lieu</td><td style="padding: 6px 12px;"><a href="${mapsUrl}" style="color:#6366f1;">${location}</a></td></tr>
      </table>
      <p style="margin-top: 16px; font-weight: bold; color: #555;">Nouvelle sélection (${modificationType}) :</p>
      ${detailsHtml}
      <p style="margin-top: 16px;">Rendez-vous dans le panneau d'administration pour gérer cette inscription.</p>
      ${eventLinkHtml}
    `
  );
  await sendMail(adminEmail, `Modification inscription — ${memberName} à ${eventTitle}`, html);
}

export async function sendEventRegistrationApproved(params: {
  to: string;
  firstName: string;
  eventTitle: string;
  startsAt: Date;
  location: string;
  wantsMeal: boolean;
  mealPrice: number;
  participationFee: number;
  equipment: { name: string; rentalCost: number; quantity: number }[];
  coverImage?: string | null;
  eventUrl: string;
}) {
  const { to, firstName, eventTitle, startsAt, location, wantsMeal, mealPrice, participationFee, equipment, coverImage, eventUrl } = params;

  const dateStr = startsAt.toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;

  const coverHtml = coverHtmlFor(coverImage);

  const lignes: { label: string; valeur: string }[] = [];
  if (wantsMeal) lignes.push({ label: "Repas", valeur: `${mealPrice}€` });
  if (participationFee > 0) lignes.push({ label: "Participation invité", valeur: `${participationFee / 100}€` });
  for (const eq of equipment) {
    const qty = eq.quantity > 1 ? `${eq.quantity}× ` : "";
    lignes.push({
      label: `Location — ${qty}${eq.name}`,
      valeur: eq.rentalCost > 0 ? `${eq.rentalCost * eq.quantity}€` : "Gratuit",
    });
  }
  const totalEuros =
    (wantsMeal ? mealPrice : 0) +
    participationFee / 100 +
    equipment.reduce((sum, eq) => sum + eq.rentalCost * eq.quantity, 0);

  const detailHtml = lignes.length > 0
    ? `
      <p style="margin-top:20px;font-weight:bold;color:#555;">Détail de vos prestations :</p>
      <table style="border-collapse:collapse;width:100%;margin-top:8px;">
        ${lignes.map((l, i) => `
          <tr${i % 2 === 1 ? ' style="background:#f9f9f9"' : ""}>
            <td style="padding:6px 12px;font-weight:bold;color:#555;">${l.label}</td>
            <td style="padding:6px 12px;">${l.valeur}</td>
          </tr>`).join("")}
        <tr style="border-top:2px solid #ddd;">
          <td style="padding:8px 12px;font-weight:bold;color:#555;">Total à régler</td>
          <td style="padding:8px 12px;font-weight:bold;">${totalEuros}€</td>
        </tr>
      </table>
      <p style="font-size:12px;color:#888;margin-top:8px;">Le règlement s'effectue en ligne depuis la fiche de l'événement, ou sur place le jour de l'événement.</p>`
    : "";

  const html = wrapHtml(
    "Inscription validée ✅",
    `
      ${coverHtml}
      <p>Bonjour ${firstName},</p>
      <p>Votre inscription à l'événement <strong>${eventTitle}</strong> a été <strong>validée</strong> par un administrateur.</p>
      <p>
        📅 ${dateStr}<br/>
        📍 <a href="${mapsUrl}" style="color:#6366f1;">${location}</a>
      </p>
      ${detailHtml}
      <p style="text-align:center;margin:24px 0;">
        <a href="${eventUrl}" style="background:#6366f1;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;">
          Voir l'événement →
        </a>
      </p>
      <p style="font-size:12px;color:#94a3b8;">Ou copiez ce lien dans votre navigateur :<br>${eventUrl}</p>
      <p style="margin-top:20px;">À bientôt !</p>
    `
  );
  await sendMail(to, `Inscription validée — ${eventTitle}`, html);
}

export async function sendEventRegistrationRejected(params: {
  to: string;
  firstName: string;
  eventTitle: string;
}) {
  const { to, firstName, eventTitle } = params;
  const html = wrapHtml(
    "Inscription refusée",
    `
      <p>Bonjour ${firstName},</p>
      <p>Votre inscription à l'événement <strong>${eventTitle}</strong> a été <strong>refusée</strong> par un administrateur.</p>
      <p>Pour plus d'informations, n'hésitez pas à contacter l'association.</p>
    `
  );
  await sendMail(to, `Inscription refusée — ${eventTitle}`, html);
}

export async function sendEventRegistrationConfirmation(params: {
  to: string;
  firstName: string;
  eventTitle: string;
  startsAt: Date;
  location: string;
  wantsMeal: boolean;
  mealPrice: number;
  participationFee: number;
  equipment: { name: string; rentalCost: number; quantity: number }[];
  coverImage?: string | null;
  eventUrl: string;
}) {
  const { to, firstName, eventTitle, startsAt, location, wantsMeal, mealPrice, participationFee, equipment, coverImage, eventUrl } = params;

  const dateStr = startsAt.toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;

  const coverHtml = coverHtmlFor(coverImage);

  const lignes: { label: string; valeur: string }[] = [];
  if (wantsMeal) lignes.push({ label: "Repas", valeur: `${mealPrice}€` });
  if (participationFee > 0) lignes.push({ label: "Participation invité", valeur: `${participationFee / 100}€` });
  for (const eq of equipment) {
    const qty = eq.quantity > 1 ? `${eq.quantity}× ` : "";
    lignes.push({ label: `Location — ${qty}${eq.name}`, valeur: `${eq.rentalCost * eq.quantity}€` });
  }

  const totalEuros =
    (wantsMeal ? mealPrice : 0) +
    participationFee / 100 +
    equipment.reduce((sum, eq) => sum + eq.rentalCost * eq.quantity, 0);

  const hasRentals = equipment.length > 0;

  const detailHtml = lignes.length > 0
    ? `
      <p style="margin-top:20px;font-weight:bold;color:#555;">Détail de votre inscription :</p>
      <table style="border-collapse:collapse;width:100%;margin-top:8px;">
        ${lignes.map((l, i) => `
          <tr${i % 2 === 1 ? ' style="background:#f9f9f9"' : ""}>
            <td style="padding:6px 12px;font-weight:bold;color:#555;">${l.label}</td>
            <td style="padding:6px 12px;">${l.valeur}</td>
          </tr>`).join("")}
        <tr style="border-top:2px solid #ddd;">
          <td style="padding:8px 12px;font-weight:bold;color:#555;">Total à régler</td>
          <td style="padding:8px 12px;font-weight:bold;">${totalEuros}€</td>
        </tr>
      </table>
      ${hasRentals
        ? `<p style="font-size:12px;color:#888;margin-top:8px;">Vos locations d'équipement sont soumises à validation par un administrateur. Le total définitif vous sera confirmé par email, après quoi vous pourrez payer en ligne depuis la fiche de l'événement, ou sur place le jour J.</p>`
        : `<p style="font-size:12px;color:#888;margin-top:8px;">Le règlement s'effectue en ligne depuis la fiche de l'événement, ou sur place le jour de l'événement.</p>`}`
    : "";

  const html = wrapHtml(
    "Inscription reçue ⏳",
    `
      ${coverHtml}
      <p>Bonjour ${firstName},</p>
      <p>Votre inscription à l'événement <strong>${eventTitle}</strong> est bien enregistrée et <strong>en attente de validation</strong> par un administrateur.</p>
      <p style="color:#888;font-size:13px;">Vous recevrez un email de confirmation dès qu'elle sera validée.</p>
      <p>
        📅 ${dateStr}<br/>
        📍 <a href="${mapsUrl}" style="color:#6366f1;">${location}</a>
      </p>
      ${detailHtml}
      <p style="text-align:center;margin:24px 0;">
        <a href="${eventUrl}" style="background:#6366f1;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;">
          Voir l'événement →
        </a>
      </p>
      <p style="font-size:12px;color:#94a3b8;">Ou copiez ce lien dans votre navigateur :<br>${eventUrl}</p>
      <p style="margin-top:20px;">À bientôt !</p>
    `
  );
  await sendMail(to, `Inscription en attente — ${eventTitle}`, html);
}

export async function sendEventFeesRecapEmail(params: {
  to: string;
  firstName: string;
  eventTitle: string;
  startsAt: Date;
  location: string;
  wantsMeal: boolean;
  mealPrice: number;
  participationFee: number;
  equipment: { name: string; rentalCost: number; quantity: number; isFree: boolean }[];
  eventUrl: string;
  coverImage?: string | null;
}) {
  const { to, firstName, eventTitle, startsAt, location, wantsMeal, mealPrice, participationFee, equipment, eventUrl, coverImage } = params;

  const dateStr = startsAt.toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;

  const coverHtml = coverHtmlFor(coverImage);

  const lignes: { label: string; valeur: string }[] = [];
  if (wantsMeal) lignes.push({ label: "Repas", valeur: `${mealPrice}€` });
  if (participationFee > 0) lignes.push({ label: "Participation invité", valeur: `${participationFee / 100}€` });
  for (const eq of equipment) {
    const qty = eq.quantity > 1 ? `${eq.quantity}× ` : "";
    lignes.push({
      label: `Location — ${qty}${eq.name}`,
      valeur: eq.isFree ? "Gratuit ✓" : `${eq.rentalCost * eq.quantity}€`,
    });
  }

  const totalEuros =
    (wantsMeal ? mealPrice : 0) +
    participationFee / 100 +
    equipment.reduce((sum, eq) => sum + (eq.isFree ? 0 : eq.rentalCost * eq.quantity), 0);

  const detailHtml = lignes.length > 0
    ? `
      <table style="border-collapse:collapse;width:100%;margin-top:8px;">
        ${lignes.map((l, i) => `
          <tr${i % 2 === 1 ? ' style="background:#f9f9f9"' : ""}>
            <td style="padding:6px 12px;font-weight:bold;color:#555;">${l.label}</td>
            <td style="padding:6px 12px;">${l.valeur}</td>
          </tr>`).join("")}
        <tr style="border-top:2px solid #ddd;">
          <td style="padding:8px 12px;font-weight:bold;color:#555;">Total à régler</td>
          <td style="padding:8px 12px;font-weight:bold;">${totalEuros}€</td>
        </tr>
      </table>`
    : "";

  const paymentHtml =
    totalEuros > 0
      ? `
      <p style="margin-top:20px;">
        <a href="${eventUrl}" style="display:inline-block;background:#4f6df5;color:#fff;padding:10px 24px;border-radius:6px;text-decoration:none;font-weight:bold;">💳 Payer en ligne</a>
      </p>
      <p style="font-size:12px;color:#888;margin-top:8px;">Ouvrez la fiche de l'événement pour régler par carte bancaire, ou réglez sur place le jour de l'événement (espèces ou chèque).</p>`
      : `<p style="margin-top:16px;color:#2e7d32;font-weight:bold;">Aucun frais à régler pour cet événement. 🎉</p>`;

  const html = wrapHtml(
    "Vos locations sont validées — récapitulatif 📋",
    `
      ${coverHtml}
      <p>Bonjour ${firstName},</p>
      <p>Vos locations d'équipement pour l'événement <strong>${eventTitle}</strong> ont été traitées par un administrateur. Voici le récapitulatif de vos frais :</p>
      <p>
        📅 ${dateStr}<br/>
        📍 <a href="${mapsUrl}" style="color:#6366f1;">${location}</a>
      </p>
      ${detailHtml}
      ${paymentHtml}
      <p style="margin-top:20px;">À bientôt !</p>
    `
  );
  await sendMail(to, `Récapitulatif des frais — ${eventTitle}`, html);
}

export async function sendNewEventNotification(params: {
  to: string;
  firstName: string;
  eventTitle: string;
  description: string;
  startsAt: Date;
  location: string;
  coverImage?: string | null;
  eventUrl: string;
}) {
  const { to, firstName, eventTitle, description, startsAt, location, coverImage, eventUrl } = params;

  const dateStr = startsAt.toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;

  const coverHtml = coverHtmlFor(coverImage);

  const html = wrapHtml(
    "Nouvel événement 🎉",
    `
      ${coverHtml}
      <p>Bonjour ${firstName},</p>
      <p>Un nouvel événement vient d'être créé :</p>
      <p>
        <strong>${eventTitle}</strong><br/>
        📅 ${dateStr}<br/>
        📍 <a href="${mapsUrl}" style="color:#6366f1;">${location}</a>
      </p>
      <p>${description}</p>
      <p style="text-align:center;margin:24px 0;">
        <a href="${eventUrl}" style="background:#6366f1;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;">
          Voir l'événement et s'inscrire →
        </a>
      </p>
      <p style="font-size:12px;color:#94a3b8;">Ou copiez ce lien dans votre navigateur :<br>${eventUrl}</p>
      <p style="font-size:12px;color:#94a3b8;margin-top:16px;">Si vous avez déjà répondu, merci de ne pas tenir compte de ce message.</p>
    `
  );
  await sendMail(to, `Nouvel événement — ${eventTitle}`, html);
}

export async function sendNewMemberNotification(params: {
  firstName: string;
  lastName: string;
  email: string;
}) {
  const adminEmail = process.env.ADMIN_EMAIL || process.env.SMTP_FROM;
  if (!adminEmail) return;

  const { firstName, lastName, email } = params;
  const html = wrapHtml(
    "Nouvelle inscription membre",
    `
      <p>Un nouveau membre vient de créer un compte sur le site des Éternels.</p>
      <table style="border-collapse: collapse; width: 100%; margin-top: 12px;">
        <tr><td style="padding: 6px 12px; font-weight: bold; color: #555;">Prénom</td><td style="padding: 6px 12px;">${firstName}</td></tr>
        <tr style="background:#f9f9f9"><td style="padding: 6px 12px; font-weight: bold; color: #555;">Nom</td><td style="padding: 6px 12px;">${lastName}</td></tr>
        <tr><td style="padding: 6px 12px; font-weight: bold; color: #555;">Email</td><td style="padding: 6px 12px;">${email}</td></tr>
      </table>
      <p style="margin-top: 16px;">
        Son adhésion est en attente — il devra compléter son profil et choisir ses activités.<br/>
        Vous pouvez gérer les membres depuis le panneau d'administration.
      </p>
    `
  );
  await sendMail(adminEmail, `Nouvelle inscription — ${firstName} ${lastName}`, html);
}

export async function sendWelcomeEmail(params: { to: string; firstName: string; verificationLink: string }) {
  const { to, firstName, verificationLink } = params;
  const html = wrapHtml(
    "Confirmez votre inscription",
    `
      <p>Bonjour ${firstName},</p>
      <p>Votre demande d'inscription aux <strong>Éternels</strong> a bien été enregistrée.</p>
      <p>Pour activer votre compte, cliquez sur le bouton ci-dessous :</p>
      <p style="text-align:center;margin:24px 0;">
        <a href="${verificationLink}" style="background:#6366f1;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;">
          Confirmer mon inscription
        </a>
      </p>
      <p style="font-size:12px;color:#94a3b8;">Ou copiez ce lien dans votre navigateur :<br>${verificationLink}</p>
      <p>Ce lien est valable 48 heures. Si vous n'avez pas créé de compte, ignorez cet email.</p>
    `
  );
  await sendMail(to, "Confirmez votre inscription — Les Éternels", html);
}

export async function sendAccountValidatedEmail(params: { to: string; firstName: string }) {
  const { to, firstName } = params;
  const html = wrapHtml(
    "Votre compte est activé ! 🎲",
    `
      <p>Bonjour ${firstName},</p>
      <p>Bonne nouvelle ! Votre compte membre sur le site des <strong>Éternels</strong> a été validé par un administrateur.</p>
      <p>Vous pouvez dès maintenant vous connecter et :</p>
      <ul>
        <li>Compléter votre profil (date de naissance, adresse, téléphone)</li>
        <li>Choisir vos activités et soumettre votre demande d'adhésion</li>
        <li>Vous inscrire aux événements de l'association</li>
      </ul>
      <p>À très bientôt sur le terrain ou autour d'une table !</p>
    `
  );
  await sendMail(to, "Compte activé — Les Éternels", html);
}

export async function sendMembershipRequestRecap(params: {
  to: string;
  firstName: string;
  year: number;
  activities: string[];
  amount: number;
}) {
  const { to, firstName, year, activities, amount } = params;
  const html = wrapHtml(
    "Récapitulatif de votre demande d'adhésion",
    `
      <p>Bonjour ${firstName},</p>
      <p>Votre demande d'adhésion pour l'année <strong>${year}</strong> a bien été enregistrée.</p>
      <p>
        Activités sélectionnées : <strong>${activities.join(", ")}</strong><br/>
        Montant à régler : <strong>${amount}€</strong>
      </p>
      <p>Votre adhésion sera activée dès validation du paiement par un administrateur.</p>
    `
  );
  await sendMail(to, "Récapitulatif de votre demande d'adhésion", html);
}

export async function sendMembershipPaymentConfirmation(params: {
  to: string;
  firstName: string;
  year: number;
  amount: number;
}) {
  const { to, firstName, year, amount } = params;
  const html = wrapHtml(
    "Paiement de cotisation confirmé ✅",
    `
      <p>Bonjour ${firstName},</p>
      <p>
        Votre paiement de <strong>${amount}€</strong> pour la cotisation
        <strong>${year}</strong> a bien été reçu et validé.
      </p>
      <p>Votre adhésion est désormais active. Bienvenue parmi nous !</p>
    `
  );
  await sendMail(to, "Paiement de cotisation confirmé ✅", html);
}

export async function sendBalanceTopUpConfirmation(params: {
  to: string;
  firstName: string;
  amountCents: number;
}) {
  const { to, firstName, amountCents } = params;
  const euros = (amountCents / 100).toFixed(2).replace(".", ",");
  const html = wrapHtml(
    "Recharge de solde confirmée ✅",
    `
      <p>Bonjour ${firstName},</p>
      <p>
        Votre recharge de <strong>${euros} €</strong> a bien été créditée sur votre
        solde comptoir.
      </p>
      <p>Vous pouvez dès à présent utiliser votre solde au comptoir lors de nos événements.</p>
    `
  );
  await sendMail(to, "Recharge de solde confirmée ✅", html);
}

export async function sendEventPaymentConfirmation(params: {
  to: string;
  firstName: string;
  eventTitle: string;
  amountCents: number;
}) {
  const { to, firstName, eventTitle, amountCents } = params;
  const euros = (amountCents / 100).toFixed(2).replace(".", ",");
  const html = wrapHtml(
    "Paiement événement confirmé ✅",
    `
      <p>Bonjour ${firstName},</p>
      <p>
        Votre paiement de <strong>${euros} €</strong> pour l'événement
        <strong>« ${eventTitle} »</strong> a bien été reçu.
      </p>
      <p>Votre inscription est désormais entièrement réglée. À bientôt !</p>
    `
  );
  await sendMail(to, `Paiement confirmé — ${eventTitle} ✅`, html);
}

type PollResultsParams = {
  question: string;
  activityLabel?: string;
  totalVotes: number;
  options: { label: string; voteCount: number }[];
  closedAt: Date;
  pollUrl: string;
  coverImage?: string | null;
};

function buildPollResultsHtml(params: PollResultsParams & { greeting?: string }): string {
  const { question, activityLabel, totalVotes, options, closedAt, pollUrl, greeting, coverImage } = params;
  const coverHtml = coverHtmlFor(coverImage);
  const sorted = [...options].sort((a, b) => b.voteCount - a.voteCount);
  const winner = sorted[0];
  const rows = sorted
    .map((o, i) => {
      const pct = totalVotes > 0 ? Math.round((o.voteCount / totalVotes) * 100) : 0;
      const isFirst = i === 0 && o.voteCount > 0;
      return `<tr${i % 2 === 1 ? ' style="background:#f9f9f9"' : ""}>
        <td style="padding:6px 12px;font-weight:${isFirst ? "bold" : "normal"};color:${isFirst ? "#4f46e5" : "#374151"};">
          ${isFirst ? "🏆 " : ""}${o.label}
        </td>
        <td style="padding:6px 12px;text-align:right;">${o.voteCount} vote${o.voteCount !== 1 ? "s" : ""}</td>
        <td style="padding:6px 12px;text-align:right;">${pct}%</td>
      </tr>`;
    })
    .join("");
  const scope = activityLabel ? `<p>Activité concernée : <strong>${activityLabel}</strong></p>` : "";
  const winnerText =
    totalVotes === 0
      ? `<p style="color:#888;">Aucun vote enregistré.</p>`
      : `<p>Résultat : <strong>${winner.label}</strong> arrive en tête avec ${winner.voteCount} vote${winner.voteCount !== 1 ? "s" : ""} (${Math.round((winner.voteCount / totalVotes) * 100)}%).</p>`;
  return wrapHtml(
    "Résultats du sondage 📊",
    `
      ${coverHtml}
      ${greeting ? `<p>${greeting}</p>` : ""}
      <p>Le sondage suivant vient de se clôturer le <strong>${closedAt.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}</strong> :</p>
      <blockquote style="border-left:4px solid #6366f1;margin:16px 0;padding:8px 16px;color:#374151;background:#f9fafb;">
        ${question}
      </blockquote>
      ${scope}
      ${winnerText}
      <p style="font-weight:bold;color:#555;margin-top:16px;">Détail des votes (${totalVotes} total) :</p>
      <table style="border-collapse:collapse;width:100%;margin-top:8px;">
        <thead>
          <tr style="background:#f1f5f9;color:#555;">
            <th style="padding:6px 12px;text-align:left;">Option</th>
            <th style="padding:6px 12px;text-align:right;">Votes</th>
            <th style="padding:6px 12px;text-align:right;">%</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="margin-top:20px;">
        <a href="${pollUrl}" style="color:#6366f1;">Voir le sondage →</a>
      </p>
    `
  );
}

export async function sendPollResultsToAdmin(params: PollResultsParams) {
  const adminEmail = process.env.ADMIN_EMAIL || process.env.SMTP_FROM;
  if (!adminEmail) return;
  const html = buildPollResultsHtml(params);
  await sendMail(adminEmail, `Résultats du sondage — ${params.question.slice(0, 60)}`, html);
}

export async function sendPollResultsToVoters(
  params: PollResultsParams,
  voters: { email: string; firstName: string }[]
) {
  await Promise.allSettled(
    voters.map((v) => {
      const html = buildPollResultsHtml({ ...params, greeting: `Bonjour ${v.firstName},` });
      return sendMail(v.email, `Résultats du sondage — ${params.question.slice(0, 60)}`, html);
    })
  );
}

export async function sendNewPollNotification(params: {
  to: string;
  firstName: string;
  question: string;
  pollUrl: string;
  activityLabel?: string;
  coverImage?: string | null;
}) {
  const { to, firstName, question, pollUrl, activityLabel, coverImage } = params;

  const coverHtml = coverHtmlFor(coverImage);

  const scope = activityLabel
    ? `<p>Ce sondage concerne l'activité <strong>${activityLabel}</strong>.</p>`
    : "";
  const html = wrapHtml(
    "Nouveau sondage 🗳️",
    `
      ${coverHtml}
      <p>Bonjour ${firstName},</p>
      <p>Un nouveau sondage vient d'être publié sur le site des <strong>Éternels</strong> :</p>
      <blockquote style="border-left:4px solid #6366f1;margin:16px 0;padding:8px 16px;color:#374151;background:#f9fafb;">
        ${question}
      </blockquote>
      ${scope}
      <p style="text-align:center;margin:24px 0;">
        <a href="${pollUrl}" style="background:#6366f1;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;">
          Participer au sondage
        </a>
      </p>
      <p style="font-size:12px;color:#94a3b8;">Ou copiez ce lien dans votre navigateur :<br>${pollUrl}</p>
    `
  );
  await sendMail(to, `Nouveau sondage — ${question.slice(0, 60)}`, html);
}

export async function sendPollVoteNotificationToAdmin(params: {
  voterName: string;
  voterEmail: string;
  question: string;
  selectedOptions: string[];
  isChange: boolean;
}) {
  const { voterName, voterEmail, question, selectedOptions, isChange } = params;
  const action = isChange ? "modifié son vote" : "voté";
  const optionsList = selectedOptions.map((o) => `<li>${o}</li>`).join("");
  const html = wrapHtml(
    `🗳️ ${voterName} a ${action}`,
    `
      <p><strong>${voterName}</strong> (<a href="mailto:${voterEmail}">${voterEmail}</a>) a ${action} sur le sondage :</p>
      <blockquote style="border-left:4px solid #6366f1;margin:16px 0;padding:8px 16px;color:#374151;background:#f9fafb;">
        ${question}
      </blockquote>
      <p><strong>Réponse${selectedOptions.length > 1 ? "s" : ""} choisie${selectedOptions.length > 1 ? "s" : ""} :</strong></p>
      <ul>${optionsList}</ul>
    `
  );
  await sendMail("les.eternels@gmail.com", `Vote sondage — ${voterName} — ${question.slice(0, 50)}`, html);
}

export async function sendCustomEmail(params: {
  to: string;
  firstName: string;
  subject: string;
  message: string;
  presidentPhone?: string | null;
}) {
  const { to, firstName, subject, message, presidentPhone } = params;
  const lines = message.split("\n").map((l) => `<p style="margin:4px 0;">${l || "&nbsp;"}</p>`).join("");
  const phoneHtml = presidentPhone
    ? `<p style="margin:4px 0;font-size:13px;color:#555;">📞 ${presidentPhone}</p>`
    : "";
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #1e1e1e;">
      <h2 style="color: #2d2d2d;">${subject}</h2>
      <p>Bonjour ${firstName},</p>
      <div style="margin:16px 0;padding:12px 16px;background:#f9fafb;border-left:4px solid #6366f1;">
        ${lines}
      </div>
      <div style="margin-top:32px;padding-top:16px;border-top:1px solid #e5e7eb;">
        <p style="margin:0;font-weight:600;color:#1e1e1e;">Association Les Éternels</p>
        ${phoneHtml}
      </div>
    </div>
  `;
  await sendMail(to, subject, html);
}

export async function sendAirsoftTrialDayUsedEmail(params: { to: string; firstName: string }) {
  const { to, firstName } = params;
  const html = wrapHtml(
    "🎯 Journée d'essai Airsoft utilisée",
    `
      <p>Bonjour ${firstName},</p>
      <p>Ta journée d'essai Airsoft aux <strong>Les Éternels</strong> a été consommée.</p>
      <p>Si tu as apprécié l'expérience et que tu souhaites continuer à participer aux sorties Airsoft, tu peux adhérer à l'activité via ta page d'adhésion.</p>
      <p>À très bientôt !</p>
    `
  );
  await sendMail(to, "Journée d'essai Airsoft utilisée — Les Éternels", html);
}

export async function sendContactFormEmail(params: {
  senderName: string;
  senderEmail: string;
  subject: string;
  message: string;
}) {
  const adminEmail = process.env.ADMIN_EMAIL || process.env.SMTP_FROM;
  if (!adminEmail) return;

  const { senderName, senderEmail, subject, message } = params;
  const lines = message.replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .split("\n").map((l) => `<p style="margin:4px 0;">${l || "&nbsp;"}</p>`).join("");

  const html = wrapHtml(
    `📩 Message de contact — ${subject}`,
    `
      <p>Un visiteur a envoyé un message via le formulaire de contact du site.</p>
      <table style="border-collapse:collapse;width:100%;margin-top:12px;">
        <tr>
          <td style="padding:6px 12px;font-weight:bold;color:#555;">Nom</td>
          <td style="padding:6px 12px;">${senderName}</td>
        </tr>
        <tr style="background:#f9f9f9">
          <td style="padding:6px 12px;font-weight:bold;color:#555;">Email</td>
          <td style="padding:6px 12px;"><a href="mailto:${senderEmail}">${senderEmail}</a></td>
        </tr>
        <tr>
          <td style="padding:6px 12px;font-weight:bold;color:#555;">Sujet</td>
          <td style="padding:6px 12px;">${subject}</td>
        </tr>
      </table>
      <p style="margin-top:20px;font-weight:bold;color:#555;">Message :</p>
      <div style="margin:8px 0;padding:12px 16px;background:#f9fafb;border-left:4px solid #6366f1;">
        ${lines}
      </div>
      <p style="margin-top:20px;font-size:12px;color:#888;">
        Répondez directement à cet email pour contacter ${senderName}.
      </p>
    `
  );

  await sendMail(
    adminEmail,
    `Contact — ${subject}`,
    html,
    { replyTo: `${senderName} <${senderEmail}>` }
  );

  // Confirmation to sender
  const confirmHtml = wrapHtml(
    "Votre message a bien été reçu",
    `
      <p>Bonjour ${senderName},</p>
      <p>Nous avons bien reçu votre message et nous vous répondrons dans les meilleurs délais.</p>
      <p style="margin-top:16px;font-weight:bold;color:#555;">Récapitulatif :</p>
      <table style="border-collapse:collapse;width:100%;margin-top:8px;">
        <tr>
          <td style="padding:6px 12px;font-weight:bold;color:#555;">Sujet</td>
          <td style="padding:6px 12px;">${subject}</td>
        </tr>
      </table>
      <div style="margin-top:12px;padding:12px 16px;background:#f9fafb;border-left:4px solid #6366f1;">
        ${lines}
      </div>
      <p style="margin-top:20px;">À bientôt !</p>
    `
  );
  await sendMail(senderEmail, "Votre message — Les Éternels", confirmHtml);
}

export async function sendAirsoftTrialDayEmail(params: { to: string; firstName: string }) {
  const { to, firstName } = params;
  const html = wrapHtml(
    "🎯 Journée d'essai Airsoft activée !",
    `
      <p>Bonjour ${firstName},</p>
      <p>Bonne nouvelle ! Un administrateur de <strong>Les Éternels</strong> t'a accordé une <strong>journée d'essai Airsoft</strong>.</p>
      <p>Cela te permet de :</p>
      <ul>
        <li>T'inscrire à la prochaine sortie Airsoft <strong>sans cotisation</strong></li>
        <li>Participer <strong>gratuitement</strong> (aucun frais de participation invité)</li>
      </ul>
      <p>Rends-toi sur le calendrier des événements pour t'inscrire à une sortie Airsoft dès maintenant !</p>
      <p>À très bientôt sur le terrain !</p>
    `
  );
  await sendMail(to, "Journée d'essai Airsoft activée — Les Éternels", html);
}

export async function sendBureauMeetingNotification(params: {
  recipients: { email: string; firstName: string }[];
  date: Date;
  location: string;
  agenda: string | null;
}) {
  const { recipients, date, location, agenda } = params;

  const dateStr = date.toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const mapsUrl = location
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`
    : null;

  const agendaHtml = agenda
    ? `<p style="margin-top:16px;font-weight:bold;color:#555;">Ordre du jour :</p>
       <div style="margin:8px 0;padding:12px 16px;background:#f9fafb;border-left:4px solid #6366f1;white-space:pre-wrap;">${agenda}</div>`
    : "";

  await Promise.allSettled(
    recipients.map(({ email, firstName }) => {
      const html = wrapHtml(
        "📋 Réunion de bureau",
        `
          <p>Bonjour ${firstName},</p>
          <p>Une réunion de bureau est planifiée :</p>
          <table style="border-collapse:collapse;width:100%;margin-top:12px;">
            <tr>
              <td style="padding:6px 12px;font-weight:bold;color:#555;">Date</td>
              <td style="padding:6px 12px;">${dateStr}</td>
            </tr>
            ${location ? `<tr style="background:#f9f9f9"><td style="padding:6px 12px;font-weight:bold;color:#555;">Lieu</td><td style="padding:6px 12px;"><a href="${mapsUrl}" style="color:#6366f1;">${location}</a></td></tr>` : ""}
          </table>
          ${agendaHtml}
          <p style="margin-top:20px;">À bientôt !</p>
        `
      );
      return sendMail(
        email,
        `Réunion de bureau — ${date.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" })}`,
        html
      );
    })
  );
}

export async function sendAGMeetingNotification(params: {
  recipients: { email: string; firstName: string }[];
  date: Date;
  location: string;
  agenda: string | null;
}) {
  const { recipients, date, location, agenda } = params;

  const dateStr = date.toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const mapsUrl = location
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`
    : null;

  const agendaHtml = agenda
    ? `<p style="margin-top:16px;font-weight:bold;color:#555;">Ordre du jour :</p>
       <div style="margin:8px 0;padding:12px 16px;background:#f9fafb;border-left:4px solid #d97706;white-space:pre-wrap;">${agenda}</div>`
    : "";

  await Promise.allSettled(
    recipients.map(({ email, firstName }) => {
      const html = wrapHtml(
        "🏛️ Assemblée Générale",
        `
          <p>Bonjour ${firstName},</p>
          <p>Une assemblée générale est organisée :</p>
          <table style="border-collapse:collapse;width:100%;margin-top:12px;">
            <tr>
              <td style="padding:6px 12px;font-weight:bold;color:#555;">Date</td>
              <td style="padding:6px 12px;">${dateStr}</td>
            </tr>
            ${location ? `<tr style="background:#f9f9f9"><td style="padding:6px 12px;font-weight:bold;color:#555;">Lieu</td><td style="padding:6px 12px;"><a href="${mapsUrl}" style="color:#d97706;">${location}</a></td></tr>` : ""}
          </table>
          ${agendaHtml}
          <p style="margin-top:20px;">À bientôt !</p>
        `
      );
      return sendMail(
        email,
        `Assemblée Générale — ${date.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" })}`,
        html
      );
    })
  );
}

export async function sendShopOrderNotificationToAdmin(params: {
  memberName: string;
  memberEmail: string;
  items: Array<{ name: string; quantity: number; unitPrice: number; customText?: string | null }>;
  total: number;
  notes?: string | null;
}) {
  const adminEmail = process.env.ADMIN_EMAIL || process.env.SMTP_FROM;
  if (!adminEmail) return;

  const { memberName, memberEmail, items, total, notes } = params;

  const rowsHtml = items.map((item, i) => {
    const euros = ((item.unitPrice * item.quantity) / 100).toFixed(2).replace(".", ",");
    const custom = item.customText ? `<br/><span style="font-size:12px;color:#6366f1;">✏️ Personnalisation : ${item.customText}</span>` : "";
    return `<tr${i % 2 === 1 ? ' style="background:#f9f9f9"' : ""}>
      <td style="padding:6px 12px;">${item.name} × ${item.quantity}${custom}</td>
      <td style="padding:6px 12px;text-align:right;">${euros} €</td>
    </tr>`;
  }).join("");

  const totalEuros = (total / 100).toFixed(2).replace(".", ",");
  const notesHtml = notes
    ? `<p style="margin-top:12px;font-size:13px;color:#555;">📝 Note : <em>${notes}</em></p>`
    : "";

  const html = wrapHtml(
    "🛍️ Nouvelle commande boutique",
    `
      <p>Un membre vient de passer une commande dans la boutique.</p>
      <table style="border-collapse:collapse;width:100%;margin-top:12px;">
        <tr>
          <td style="padding:6px 12px;font-weight:bold;color:#555;">Membre</td>
          <td style="padding:6px 12px;">${memberName} (<a href="mailto:${memberEmail}">${memberEmail}</a>)</td>
        </tr>
      </table>
      <p style="margin-top:16px;font-weight:bold;color:#555;">Articles commandés :</p>
      <table style="border-collapse:collapse;width:100%;margin-top:8px;">
        <thead>
          <tr style="background:#f1f5f9;color:#555;">
            <th style="padding:6px 12px;text-align:left;">Article</th>
            <th style="padding:6px 12px;text-align:right;">Montant</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot>
          <tr style="border-top:2px solid #ddd;">
            <td style="padding:8px 12px;font-weight:bold;color:#555;">Total</td>
            <td style="padding:8px 12px;text-align:right;font-weight:bold;">${totalEuros} €</td>
          </tr>
        </tfoot>
      </table>
      ${notesHtml}
      <p style="margin-top:20px;">Rendez-vous dans le panneau d'administration › Boutique pour traiter cette commande.</p>
    `
  );

  await sendMail(adminEmail, `Nouvelle commande boutique — ${memberName}`, html);
}

const SHOP_STATUS_LABELS: Record<string, string> = {
  PENDING: "En attente",
  CONFIRMED: "Confirmée",
  CANCELLED: "Annulée",
  DELIVERED: "Livrée",
  PAID: "Payée",
};

type ShopOrderEmailItem = { name: string; quantity: number; unitPrice: number; customText?: string | null };

function buildShopOrderRowsHtml(items: ShopOrderEmailItem[], cancelled: boolean): string {
  return items.map((item, i) => {
    const euros = cancelled ? "0,00" : ((item.unitPrice * item.quantity) / 100).toFixed(2).replace(".", ",");
    const custom = item.customText
      ? `<br/><span style="font-size:12px;color:#6366f1;">✏️ ${item.customText}</span>`
      : "";
    return `<tr${i % 2 === 1 ? ' style="background:#f9f9f9"' : ""}>
      <td style="padding:6px 12px;">${item.name} × ${item.quantity}${custom}</td>
      <td style="padding:6px 12px;text-align:right;">${euros} €</td>
    </tr>`;
  }).join("");
}

export async function sendShopOrderStatusChangeToMember(params: {
  to: string;
  firstName: string;
  orderId: string;
  newStatus: string;
  items: ShopOrderEmailItem[];
  total: number;
  notes?: string | null;
}) {
  const { to, firstName, newStatus, items, total, notes } = params;
  const statusLabel = SHOP_STATUS_LABELS[newStatus] ?? newStatus;
  const isCancelled = newStatus === "CANCELLED";
  const displayTotal = isCancelled ? 0 : total;
  const totalEuros = (displayTotal / 100).toFixed(2).replace(".", ",");
  const rowsHtml = buildShopOrderRowsHtml(items, isCancelled);
  const notesHtml = notes ? `<p style="margin-top:12px;font-size:13px;color:#555;">📝 Note : <em>${notes}</em></p>` : "";
  const cancelledMsg = isCancelled ? `<p style="color:#dc2626;margin-top:8px;">Votre commande a été annulée. Le stock des articles a été remis à disposition.</p>` : "";

  const html = wrapHtml(
    `Votre commande boutique — ${statusLabel}`,
    `
      <p>Bonjour ${firstName},</p>
      <p>Le statut de votre commande a été mis à jour : <strong>${statusLabel}</strong>.</p>
      ${cancelledMsg}
      <p style="margin-top:16px;font-weight:bold;color:#555;">Récapitulatif de la commande :</p>
      <table style="border-collapse:collapse;width:100%;margin-top:8px;">
        <thead>
          <tr style="background:#f1f5f9;color:#555;">
            <th style="padding:6px 12px;text-align:left;">Article</th>
            <th style="padding:6px 12px;text-align:right;">Montant</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot>
          <tr style="border-top:2px solid #ddd;">
            <td style="padding:8px 12px;font-weight:bold;color:#555;">Total</td>
            <td style="padding:8px 12px;text-align:right;font-weight:bold;">${totalEuros} €</td>
          </tr>
        </tfoot>
      </table>
      ${notesHtml}
      <p style="margin-top:20px;">Pour toute question, n'hésitez pas à contacter l'association.</p>
    `
  );
  await sendMail(to, `Commande boutique — ${statusLabel}`, html);
}

export async function sendShopOrderStatusChangeToAdmin(params: {
  memberName: string;
  memberEmail: string;
  orderId: string;
  newStatus: string;
  items: ShopOrderEmailItem[];
  total: number;
  notes?: string | null;
}) {
  const adminEmail = process.env.ADMIN_EMAIL || process.env.SMTP_FROM;
  if (!adminEmail) return;

  const { memberName, memberEmail, newStatus, items, total, notes } = params;
  const statusLabel = SHOP_STATUS_LABELS[newStatus] ?? newStatus;
  const isCancelled = newStatus === "CANCELLED";
  const displayTotal = isCancelled ? 0 : total;
  const totalEuros = (displayTotal / 100).toFixed(2).replace(".", ",");
  const rowsHtml = buildShopOrderRowsHtml(items, isCancelled);
  const notesHtml = notes ? `<p style="margin-top:12px;font-size:13px;color:#555;">📝 Note : <em>${notes}</em></p>` : "";

  const html = wrapHtml(
    `🛍️ Mise à jour commande boutique — ${statusLabel}`,
    `
      <p>Le statut d'une commande boutique a été mis à jour.</p>
      <table style="border-collapse:collapse;width:100%;margin-top:12px;">
        <tr>
          <td style="padding:6px 12px;font-weight:bold;color:#555;">Membre</td>
          <td style="padding:6px 12px;">${memberName} (<a href="mailto:${memberEmail}">${memberEmail}</a>)</td>
        </tr>
        <tr style="background:#f9f9f9">
          <td style="padding:6px 12px;font-weight:bold;color:#555;">Nouveau statut</td>
          <td style="padding:6px 12px;font-weight:bold;">${statusLabel}</td>
        </tr>
      </table>
      <p style="margin-top:16px;font-weight:bold;color:#555;">Articles :</p>
      <table style="border-collapse:collapse;width:100%;margin-top:8px;">
        <thead>
          <tr style="background:#f1f5f9;color:#555;">
            <th style="padding:6px 12px;text-align:left;">Article</th>
            <th style="padding:6px 12px;text-align:right;">Montant</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot>
          <tr style="border-top:2px solid #ddd;">
            <td style="padding:8px 12px;font-weight:bold;color:#555;">Total</td>
            <td style="padding:8px 12px;text-align:right;font-weight:bold;">${totalEuros} €</td>
          </tr>
        </tfoot>
      </table>
      ${notesHtml}
    `
  );
  await sendMail(adminEmail, `Commande boutique — ${memberName} — ${statusLabel}`, html);
}

export async function sendMemberActionToAdmin(params: {
  memberName: string;
  memberEmail: string;
  action: string;
  details: { label: string; value: string }[];
}) {
  const adminEmail = process.env.ADMIN_EMAIL || process.env.SMTP_FROM;
  if (!adminEmail) return;

  const { memberName, memberEmail, action, details } = params;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const rows = details.map((d, i) => `
    <tr${i % 2 === 1 ? ' style="background:#f9f9f9"' : ""}>
      <td style="padding:6px 12px;font-weight:bold;color:#555;">${esc(d.label)}</td>
      <td style="padding:6px 12px;">${esc(d.value)}</td>
    </tr>`).join("");

  const html = wrapHtml(
    `📬 Action membre — ${esc(action)}`,
    `
      <p>Un membre vient d'effectuer une action sur le site.</p>
      <table style="border-collapse:collapse;width:100%;margin-top:12px;">
        <tr>
          <td style="padding:6px 12px;font-weight:bold;color:#555;">Membre</td>
          <td style="padding:6px 12px;">${esc(memberName)} (<a href="mailto:${esc(memberEmail)}">${esc(memberEmail)}</a>)</td>
        </tr>
        <tr style="background:#f9f9f9">
          <td style="padding:6px 12px;font-weight:bold;color:#555;">Action</td>
          <td style="padding:6px 12px;font-weight:bold;">${esc(action)}</td>
        </tr>
        ${rows}
      </table>
    `
  );

  await sendMail(adminEmail, `Action membre — ${memberName} — ${action}`, html);
}

export async function sendPasswordResetEmail(params: { to: string; firstName: string; resetLink: string }) {
  const { to, firstName, resetLink } = params;
  const html = wrapHtml(
    "Réinitialisation de votre mot de passe",
    `
      <p>Bonjour ${firstName},</p>
      <p>Vous avez demandé à réinitialiser votre mot de passe sur le site des <strong>Éternels</strong>.</p>
      <p>Cliquez sur le bouton ci-dessous pour choisir un nouveau mot de passe :</p>
      <p style="text-align:center;margin:24px 0;">
        <a href="${resetLink}" style="background:#6366f1;color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;">
          Réinitialiser mon mot de passe
        </a>
      </p>
      <p style="font-size:12px;color:#94a3b8;">Ou copiez ce lien dans votre navigateur :<br>${resetLink}</p>
      <p>Ce lien est valable <strong>1 heure</strong>. Si vous n'avez pas effectué cette demande, ignorez cet email — votre mot de passe restera inchangé.</p>
    `
  );
  await sendMail(to, "Réinitialisation de votre mot de passe — Les Éternels", html);
}

type RegistrationSummaryItem = {
  memberName: string;
  memberEmail: string;
  status: string;
  wantsMeal: boolean;
  participationFee: number;
  mealOrders: { label: string; quantity: number }[];
  drinkOrders: { label: string; quantity: number }[];
  rentals: { name: string; quantity: number; isFree: boolean }[];
};

export async function sendEventRegistrationSummary(params: {
  to: string;
  eventTitle: string;
  startsAt: Date;
  location: string;
  eventUrl?: string;
  coverImage?: string | null;
  registrations: RegistrationSummaryItem[];
}) {
  const { to, eventTitle, startsAt, location, eventUrl, coverImage, registrations } = params;

  const dateStr = startsAt.toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
  const coverHtml = coverHtmlFor(coverImage);
  const eventLinkHtml = eventUrl
    ? `<p style="margin-top:16px;"><a href="${eventUrl}" style="color:#6366f1;">Voir l'événement →</a></p>`
    : "";

  const statusLabel = (s: string) =>
    s === "APPROVED" ? "Confirmé" : s === "PENDING" ? "En attente" : "Refusé";

  const rowsHtml = registrations.map((r, i) => {
    const bg = i % 2 === 0 ? "" : ' style="background:#f9f9f9"';
    const prestations: string[] = [];
    if (r.wantsMeal) prestations.push("Repas");
    if (r.participationFee > 0) prestations.push(`Participation invité ${r.participationFee / 100}€`);
    for (const m of r.mealOrders) prestations.push(`${m.quantity}× ${m.label}`);
    for (const d of r.drinkOrders) prestations.push(`${d.quantity}× ${d.label}`);
    for (const eq of r.rentals) {
      if (!eq.isFree) prestations.push(`Location ${eq.quantity}× ${eq.name}`);
    }
    return `<tr${bg}>
      <td style="padding:6px 10px;border:1px solid #e5e7eb;">${r.memberName}</td>
      <td style="padding:6px 10px;border:1px solid #e5e7eb;">${r.memberEmail}</td>
      <td style="padding:6px 10px;border:1px solid #e5e7eb;">${statusLabel(r.status)}</td>
      <td style="padding:6px 10px;border:1px solid #e5e7eb;">${prestations.join(", ") || "—"}</td>
    </tr>`;
  }).join("");

  const html = wrapHtml(
    `Récapitulatif des inscriptions — ${eventTitle}`,
    `
      ${coverHtml}
      <p>Voici le récapitulatif des inscriptions pour l'événement <strong>${eventTitle}</strong>.</p>
      <table style="border-collapse:collapse;width:100%;margin-top:12px;">
        <tr><td style="padding:6px 12px;font-weight:bold;color:#555;">Date</td><td style="padding:6px 12px;">${dateStr}</td></tr>
        <tr style="background:#f9f9f9"><td style="padding:6px 12px;font-weight:bold;color:#555;">Lieu</td><td style="padding:6px 12px;"><a href="${mapsUrl}" style="color:#6366f1;">${location}</a></td></tr>
        <tr><td style="padding:6px 12px;font-weight:bold;color:#555;">Inscriptions</td><td style="padding:6px 12px;"><strong>${registrations.length}</strong></td></tr>
      </table>
      <p style="margin-top:20px;font-weight:bold;color:#555;">Détail des inscriptions :</p>
      <table style="border-collapse:collapse;width:100%;font-size:13px;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="padding:6px 10px;border:1px solid #e5e7eb;text-align:left;">Membre</th>
            <th style="padding:6px 10px;border:1px solid #e5e7eb;text-align:left;">Email</th>
            <th style="padding:6px 10px;border:1px solid #e5e7eb;text-align:left;">Statut</th>
            <th style="padding:6px 10px;border:1px solid #e5e7eb;text-align:left;">Prestations</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${eventLinkHtml}
    `
  );

  await sendMail(to, `Récapitulatif des inscriptions — ${eventTitle}`, html);
}
