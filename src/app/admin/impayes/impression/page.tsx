export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { sessionHasAccess } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import PrintTrigger from "./PrintTrigger";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Éléments impayés — Les Éternels" };

function fmtDate(date: Date) {
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function fmtAmount(euros: number) {
  return euros.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
}

export default async function PrintImpayesPage() {
  const session = await getServerSession(authOptions);
  if (!session || !sessionHasAccess(session.user, "members")) {
    redirect("/login");
  }

  const users = await prisma.user.findMany({
    where: {
      OR: [
        { membership: { isPaid: false } },
        {
          registrations: {
            some: {
              status: { not: "REJECTED" },
              OR: [
                { participationFee: { gt: 0 }, participationPaid: false },
                { wantsMeal: true, mealPaid: false },
                { rentals: { some: { isPaid: false, isFree: false } } },
              ],
            },
          },
        },
      ],
    },
    select: {
      id: true,
      firstName: true,
      name: true,
      email: true,
      membership: {
        select: {
          year: true,
          amount: true,
          isPaid: true,
          createdAt: true,
        },
      },
      registrations: {
        where: {
          status: { not: "REJECTED" },
          OR: [
            { participationFee: { gt: 0 }, participationPaid: false },
            { wantsMeal: true, mealPaid: false },
            { rentals: { some: { isPaid: false, isFree: false } } },
          ],
        },
        select: {
          id: true,
          wantsMeal: true,
          mealPaid: true,
          participationFee: true,
          participationPaid: true,
          createdAt: true,
          event: {
            select: {
              id: true,
              title: true,
              startsAt: true,
              mealPrice: true,
            },
          },
          rentals: {
            where: { isPaid: false, isFree: false },
            select: {
              quantity: true,
              equipment: {
                select: { name: true, rentalCost: true },
              },
            },
          },
        },
        orderBy: { event: { startsAt: "desc" } },
      },
    },
    orderBy: [{ name: "asc" }, { firstName: "asc" }],
  });

  // Build per-member unpaid summary
  type MemberSummary = {
    id: string;
    firstName: string;
    name: string;
    email: string;
    cotisation: { year: number; amount: number } | null;
    registrations: {
      eventTitle: string;
      eventDate: Date;
      lines: { label: string; amount: number }[];
      subtotal: number;
    }[];
    total: number;
  };

  const members: MemberSummary[] = [];

  for (const u of users) {
    let total = 0;
    const cotisation =
      u.membership && !u.membership.isPaid
        ? { year: u.membership.year, amount: u.membership.amount }
        : null;
    if (cotisation) total += cotisation.amount;

    const registrations: MemberSummary["registrations"] = [];
    for (const reg of u.registrations) {
      const lines: { label: string; amount: number }[] = [];

      if (reg.wantsMeal && !reg.mealPaid) {
        // mealPrice is stored in euros
        lines.push({ label: "Repas", amount: reg.event.mealPrice });
      }
      if (reg.participationFee > 0 && !reg.participationPaid) {
        // participationFee is stored in centimes
        lines.push({ label: "Frais de participation", amount: reg.participationFee / 100 });
      }
      for (const rental of reg.rentals) {
        // rentalCost is stored in euros
        lines.push({
          label: `Location : ${rental.equipment.name} × ${rental.quantity}`,
          amount: rental.equipment.rentalCost * rental.quantity,
        });
      }

      if (lines.length === 0) continue;

      const subtotal = lines.reduce((s, l) => s + l.amount, 0);
      total += subtotal;
      registrations.push({
        eventTitle: reg.event.title,
        eventDate: reg.event.startsAt,
        lines,
        subtotal,
      });
    }

    if (cotisation || registrations.length > 0) {
      members.push({
        id: u.id,
        firstName: u.firstName,
        name: u.name,
        email: u.email,
        cotisation,
        registrations,
        total,
      });
    }
  }

  const grandTotal = members.reduce((s, m) => s + m.total, 0);

  return (
    <>
      <PrintTrigger />
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { margin: 0; background: white !important; color: black !important; }
          table { page-break-inside: auto; }
          tr { page-break-inside: avoid; }
          .member-section { page-break-inside: avoid; }
          h2 { page-break-before: auto; }
        }
        body { font-family: Arial, sans-serif; font-size: 13px; color: #1a1a1a !important; background: white !important; color-scheme: light; }
        h1 { font-size: 20px; margin: 0 0 4px; color: #1a1a1a !important; }
        h2 { font-size: 13px; font-weight: bold; margin: 18px 0 4px; color: #1a1a1a !important; border-bottom: 1px solid #ccc; padding-bottom: 3px; }
        h3 { font-size: 11px; font-weight: bold; margin: 10px 0 4px; color: #555 !important; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
        th { background: #eee !important; color: #1a1a1a !important; text-align: left; padding: 4px 8px; font-size: 11px; }
        td { background: white !important; color: #1a1a1a !important; padding: 3px 8px; border-bottom: 1px solid #eee; font-size: 11px; }
        .meta { color: #555; font-size: 12px; margin-bottom: 4px; }
        .header-bar { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #333; padding-bottom: 12px; margin-bottom: 16px; }
        .header-meta { text-align: right; font-size: 12px; color: #555; }
        .total-row td { font-weight: bold; border-top: 2px solid #ccc; background: #f9f9f9 !important; }
        .grand-total { margin-top: 24px; border-top: 3px solid #333; padding-top: 10px; text-align: right; font-size: 14px; font-weight: bold; }
        .badge-unpaid { color: #dc2626 !important; font-weight: bold; }
        .amount { text-align: right; white-space: nowrap; }
        .subtotal-row td { font-style: italic; color: #555 !important; }
        .member-info { font-size: 11px; color: #666; margin-left: 6px; font-weight: normal; }
      `}</style>

      <div style={{ maxWidth: 900, margin: "0 auto", padding: "20px 24px" }}>
        {/* Header */}
        <div className="header-bar">
          <div>
            <p className="meta">Les Éternels — Récapitulatif des impayés</p>
            <h1>Éléments impayés par membre</h1>
          </div>
          <div className="header-meta">
            <div>Imprimé le {fmtDate(new Date())}</div>
            <div>{members.length} membre{members.length !== 1 ? "s" : ""} · Total : {fmtAmount(grandTotal)}</div>
          </div>
        </div>

        {members.length === 0 ? (
          <p className="meta">Aucun élément impayé.</p>
        ) : (
          <>
            {members.map((m) => (
              <div key={m.id} className="member-section">
                <h2>
                  {m.firstName} {m.name}
                  <span className="member-info">— {m.email}</span>
                </h2>

                <table>
                  <thead>
                    <tr>
                      <th>Élément</th>
                      <th style={{ width: 120 }}>Détail</th>
                      <th className="amount" style={{ width: 90 }}>Montant</th>
                    </tr>
                  </thead>
                  <tbody>
                    {m.cotisation && (
                      <tr>
                        <td>Cotisation {m.cotisation.year}/{m.cotisation.year + 1}</td>
                        <td><span className="badge-unpaid">Non payée</span></td>
                        <td className="amount">{fmtAmount(m.cotisation.amount)}</td>
                      </tr>
                    )}
                    {m.registrations.map((reg, ri) => (
                      <>
                        {reg.lines.map((line, li) => (
                          <tr key={`${ri}-${li}`}>
                            <td>
                              {li === 0 ? (
                                <><strong>{reg.eventTitle}</strong> <span style={{ color: "#888", fontSize: 10 }}>{fmtDate(reg.eventDate)}</span></>
                              ) : (
                                <span style={{ paddingLeft: 12 }}></span>
                              )}
                            </td>
                            <td>{line.label}</td>
                            <td className="amount">{fmtAmount(line.amount)}</td>
                          </tr>
                        ))}
                        {reg.lines.length > 1 && (
                          <tr className="subtotal-row" key={`sub-${ri}`}>
                            <td colSpan={2} style={{ textAlign: "right", paddingRight: 8 }}>Sous-total événement</td>
                            <td className="amount">{fmtAmount(reg.subtotal)}</td>
                          </tr>
                        )}
                      </>
                    ))}
                    <tr className="total-row">
                      <td colSpan={2} style={{ textAlign: "right" }}>Total impayé</td>
                      <td className="amount">{fmtAmount(m.total)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ))}

            <div className="grand-total">
              Total général impayé : {fmtAmount(grandTotal)}
            </div>
          </>
        )}
      </div>
    </>
  );
}
