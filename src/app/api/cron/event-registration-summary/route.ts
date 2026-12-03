export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendEventRegistrationSummary } from "@/lib/mail";

const PARIS_TZ = "Europe/Paris";

function parisDateString(d: Date): string {
  return d.toLocaleDateString("fr-FR", { timeZone: PARIS_TZ, year: "numeric", month: "2-digit", day: "2-digit" });
}

function parisHour(d: Date): number {
  return parseInt(d.toLocaleString("fr-FR", { timeZone: PARIS_TZ, hour: "2-digit", hour12: false }).split(":")[0], 10);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
    }
  }

  const now = new Date();
  const tomorrow = new Date(now.getTime() + 86400000);
  const tomorrowParis = parisDateString(tomorrow);
  const currentHourParis = parisHour(now);

  // Fetch events that haven't had a summary email sent, starting within the next 7 days or still upcoming
  const events = await prisma.event.findMany({
    where: {
      summaryEmailSentAt: null,
      startsAt: { gte: new Date(now.getTime() - 86400000 * 2) }, // allow up to 2 days past to catch missed ones
    },
    select: {
      id: true,
      title: true,
      startsAt: true,
      location: true,
      activityType: true,
      mealPrice: true,
      registrationDeadline: true,
      registrations: {
        where: { status: { not: "REJECTED" } },
        include: {
          user: { select: { firstName: true, name: true, email: true } },
          mealOrders: {
            include: { menu: { select: { label: true } } },
          },
          drinkOrders: {
            include: { drink: { select: { label: true } } },
          },
          rentals: {
            include: { equipment: { select: { name: true } } },
          },
        },
      },
    },
  });

  let processed = 0;

  for (const event of events) {
    const hasDeadline = event.registrationDeadline != null;
    const deadlinePassed = hasDeadline && event.registrationDeadline! <= now;
    const isEventTomorrow = !hasDeadline && parisDateString(event.startsAt) === tomorrowParis;
    const isTenAMOrLater = currentHourParis >= 10;

    const shouldSend = deadlinePassed || (isEventTomorrow && isTenAMOrLater);
    if (!shouldSend) continue;

    // Mark immediately to avoid duplicates
    await prisma.event.update({ where: { id: event.id }, data: { summaryEmailSentAt: now } });

    // Build recipient list: admin + activity responsables (deduplicated)
    const adminEmail = process.env.ADMIN_EMAIL || process.env.SMTP_FROM;
    const recipientEmails = new Set<string>();
    if (adminEmail) recipientEmails.add(adminEmail);

    if (event.activityType && event.activityType !== "AUTRE") {
      const responsables = await prisma.user.findMany({
        where: {
          bureauRoles: {
            some: { bureauRole: { activityKey: event.activityType } },
          },
        },
        select: { email: true },
      });
      for (const r of responsables) recipientEmails.add(r.email);
    }

    if (recipientEmails.size === 0) {
      processed++;
      continue;
    }

    const baseUrl = process.env.NEXTAUTH_URL ?? "http://localhost:3001";
    const eventUrl = `${baseUrl}/calendar?event=${event.id}`;

    // Build registration summary items
    const registrations = event.registrations.map((reg) => ({
      memberName: `${reg.user.firstName} ${reg.user.name}`,
      memberEmail: reg.user.email,
      status: reg.status,
      wantsMeal: reg.wantsMeal,
      participationFee: reg.participationFee,
      mealOrders: reg.mealOrders
        .filter((o) => o.menu)
        .map((o) => ({ label: o.menu!.label, quantity: o.quantity })),
      drinkOrders: reg.drinkOrders
        .filter((o) => o.drink)
        .map((o) => ({ label: o.drink!.label, quantity: o.quantity })),
      rentals: reg.rentals.map((r) => ({
        name: r.equipment.name,
        quantity: r.quantity,
        isFree: r.isFree,
      })),
    }));

    await Promise.all(
      Array.from(recipientEmails).map((to) =>
        sendEventRegistrationSummary({
          to,
          eventTitle: event.title,
          startsAt: event.startsAt,
          location: event.location,
          eventUrl,
          registrations,
        })
      )
    );

    processed++;
  }

  return NextResponse.json({ processed });
}
