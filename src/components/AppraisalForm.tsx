"use client";

import { useRef, useState } from "react";
import { sendLead, track } from "@/lib/track";
import { Honeypot, PrivacyNote } from "@/components/LeadFormExtras";

const TYPES = [
  "Casa",
  "Departamento",
  "Terreno / lote",
  "Finca / campo",
  "Local / oficina / galpón",
  "Negocio / fondo de comercio",
  "Otro",
];
const GOALS = ["Vender", "Alquilar", "Solo saber el valor"];

export default function AppraisalForm({ phoneHref }: { phoneHref: string }) {
  const [form, setForm] = useState({
    name: "",
    phone: "",
    type: TYPES[0],
    goal: GOALS[0],
    address: "",
    area: "",
    notes: "",
  });
  const set =
    (k: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [k]: e.target.value }));

  const trap = useRef<HTMLInputElement>(null);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const property = [
      `Tipo: ${form.type}`,
      `Para: ${form.goal}`,
      `Ubicación: ${form.address}`,
      form.area ? `Superficie aprox.: ${form.area} m²` : "",
      form.notes ? `Comentarios: ${form.notes}` : "",
    ].filter(Boolean);
    const contact = [`Nombre: ${form.name}`, form.phone ? `Teléfono: ${form.phone}` : ""].filter(
      Boolean
    );
    const text = [
      "Hola NÚA, quiero pedir una tasación.",
      property.join("\n"),
      contact.join("\n"),
    ].join("\n\n");
    track("tasacion");
    sendLead({
      kind: "tasacion",
      name: form.name,
      phone: form.phone,
      message: form.notes,
      details: {
        tipo: form.type,
        para: form.goal,
        ubicacion: form.address,
        ...(form.area ? { superficie: `${form.area} m²` } : {}),
      },
      empresa: trap.current?.value,
    });
    window.open(`https://wa.me/${phoneHref}?text=${encodeURIComponent(text)}`, "_blank");
  };

  const field = "nua-input mt-2";
  const label = "text-eyebrow text-sage-500";

  return (
    <form onSubmit={onSubmit} className="relative mt-8 grid gap-6 sm:grid-cols-2">
      <Honeypot inputRef={trap} />
      <label className="block">
        <span className={label}>Tipo de propiedad</span>
        <select value={form.type} onChange={set("type")} className={`${field} cursor-pointer`}>
          {TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className={label}>¿Qué querés hacer?</span>
        <select value={form.goal} onChange={set("goal")} className={`${field} cursor-pointer`}>
          {GOALS.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      <label className="block sm:col-span-2">
        <span className={label}>Dirección o zona</span>
        <input
          required
          value={form.address}
          onChange={set("address")}
          autoComplete="street-address"
          enterKeyHint="next"
          className={field}
          placeholder="Ej: Barrio Pueyrredón, San Rafael"
        />
      </label>
      <label className="block">
        <span className={label}>Superficie aprox. (m²)</span>
        <input
          value={form.area}
          onChange={set("area")}
          inputMode="numeric"
          className={field}
          placeholder="Opcional"
        />
      </label>
      <label className="block">
        <span className={label}>Tu nombre</span>
        <input
          required
          value={form.name}
          onChange={set("name")}
          name="name"
          autoComplete="name"
          autoCapitalize="words"
          enterKeyHint="next"
          className={field}
          placeholder="Nombre"
        />
      </label>
      <label className="block sm:col-span-2">
        <span className={label}>Teléfono</span>
        <input
          value={form.phone}
          onChange={set("phone")}
          type="tel"
          name="tel"
          autoComplete="tel"
          inputMode="tel"
          className={field}
          placeholder="Opcional: te respondemos por WhatsApp igual"
        />
      </label>
      <label className="block sm:col-span-2">
        <span className={label}>Algo más que debamos saber</span>
        <textarea
          rows={3}
          value={form.notes}
          onChange={set("notes")}
          className={`${field} resize-none`}
          placeholder="Ambientes, estado, si tiene escritura, apuro por vender…"
        />
      </label>
      <div className="sm:col-span-2">
        <button
          type="submit"
          className="group inline-flex w-full items-center justify-center gap-3 rounded-full bg-moss-600 px-8 py-4 text-sm font-medium text-mint-100 transition-colors hover:bg-moss-700"
        >
          Pedir tasación por WhatsApp
          <span className="transition-transform group-hover:translate-x-1">→</span>
        </button>
        <PrivacyNote className="mt-3" />
      </div>
    </form>
  );
}
