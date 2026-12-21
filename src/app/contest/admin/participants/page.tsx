import { requireContestStaff } from "@/lib/contest/auth";
import { contestDb } from "@/lib/contest/db";
import type { ParticipantRow } from "@/lib/contest/types";
import ParticipantsTable from "./participants-table";

export const dynamic = "force-dynamic";
export const metadata = { title: "المشاركون" };

function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.length <= 4 ? "••••" : `•••• ${digits.slice(-4)}`;
}

export default async function ParticipantsPage() {
  await requireContestStaff("participant_manager");

  const db = contestDb();
  const [participantsResult, teachersResult] = await Promise.all([
    db
      .from<ParticipantRow>("contest_participants")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500),
    db.from<{ id: string; name: string }>("teachers").select("id, name").limit(2000),
  ]);

  const participants = participantsResult.data ?? [];
  const centerNames = new Map((teachersResult.data ?? []).map((t) => [t.id, t.name]));

  const rows = participants.map((participant) => ({
    id: participant.id,
    display_name: participant.display_name,
    full_name: participant.full_name,
    phone_masked: maskPhone(participant.whatsapp_number),
    verified: Boolean(participant.whatsapp_verified_at),
    track: participant.academic_track,
    system: participant.educational_system,
    governorate: participant.governorate,
    center: participant.center_id ? centerNames.get(participant.center_id) ?? "—" : "بدون سنتر",
    status: participant.participant_status,
    created_at: participant.created_at,
  }));

  const counts = {
    total: rows.length,
    verified: rows.filter((r) => r.verified).length,
    active: rows.filter((r) => r.status === "active").length,
    waiting: rows.filter((r) => r.status === "registered").length,
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold">المشاركون</h1>
        <p className="mt-2 text-sm leading-7 text-slate-600">
          التحقق من الواتساب مش موافقة على المشاركة. الموافقة قرار منفصل هنا، وكل قرار بيتسجل في سجل التدقيق.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "إجمالي المشاركين", value: counts.total },
          { label: "أرقام متأكدة", value: counts.verified },
          { label: "مشاركون نشطون", value: counts.active },
          { label: "مستني موافقة", value: counts.waiting },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">{card.label}</p>
            <p className="mt-1 text-2xl font-extrabold text-sky-700">{card.value}</p>
          </div>
        ))}
      </section>

      <ParticipantsTable rows={rows} />
    </div>
  );
}
