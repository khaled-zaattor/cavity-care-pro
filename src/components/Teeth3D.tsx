import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { TreatmentPlan, TreatmentRecord } from "@/api/clinic";

/**
 * 3D dental chart (FDI numbering): every tooth coloured by its status, built
 * from the patient's treatment records and pending treatment plans. Drag to
 * rotate, scroll to zoom, click a tooth to see its history.
 */

export type ToothStatus = "healthy" | "treated" | "in_progress" | "planned" | "extracted";

export const TOOTH_STATUS: Record<ToothStatus, { label: string; color: string }> = {
  healthy: { label: "سليم", color: "#f4f1ea" },
  treated: { label: "معالج", color: "#22c55e" },
  in_progress: { label: "قيد العلاج", color: "#f59e0b" },
  planned: { label: "مخطط له", color: "#8b5cf6" },
  extracted: { label: "مقلوع", color: "#94a3b8" },
};

const EXTRACTION = /قلع|خلع|extract/i;

export interface ToothInfo {
  status: ToothStatus;
  records: TreatmentRecord[];
  plans: TreatmentPlan[];
}

const splitTeeth = (value: string | null | undefined) =>
  (value ?? "").split(/[,،\s]+/).map((t) => t.trim()).filter((t) => /^\d{2}$/.test(t));

/** Status of every tooth that has a record or a pending plan. */
export function toothStatuses(records: TreatmentRecord[] = [], plans: TreatmentPlan[] = []): Map<string, ToothInfo> {
  const map = new Map<string, ToothInfo>();
  const get = (t: string) => {
    if (!map.has(t)) map.set(t, { status: "healthy", records: [], plans: [] });
    return map.get(t)!;
  };
  for (const r of records) for (const t of splitTeeth(r.tooth_number)) get(t).records.push(r);
  for (const p of plans) if (!p.is_executed) for (const t of splitTeeth(p.tooth_number)) get(t).plans.push(p);

  for (const info of map.values()) {
    const name = (r: TreatmentRecord) => `${r.treatment?.name ?? ""} ${r.sub_treatment?.name ?? ""}`;
    if (info.records.some((r) => EXTRACTION.test(name(r)) && r.is_completed)) info.status = "extracted";
    else if (info.records.some((r) => !r.is_completed)) info.status = "in_progress";
    else if (info.plans.length > 0) info.status = "planned";
    else if (info.records.length > 0) info.status = "treated";
    // newest first for the detail panel
    info.records.sort((a, b) => (b.performed_at ?? "").localeCompare(a.performed_at ?? ""));
  }
  return map;
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

type Kind = "incisor" | "canine" | "premolar" | "molar";

/** position 1..8 from the midline → tooth kind and crown size (width, height, depth) */
const ADULT: { kind: Kind; w: number; h: number; d: number }[] = [
  { kind: "incisor", w: 0.86, h: 1.05, d: 0.42 },
  { kind: "incisor", w: 0.68, h: 0.95, d: 0.4 },
  { kind: "canine", w: 0.76, h: 1.1, d: 0.62 },
  { kind: "premolar", w: 0.7, h: 0.82, d: 0.72 },
  { kind: "premolar", w: 0.68, h: 0.8, d: 0.72 },
  { kind: "molar", w: 1.02, h: 0.72, d: 0.95 },
  { kind: "molar", w: 0.95, h: 0.7, d: 0.9 },
  { kind: "molar", w: 0.86, h: 0.66, d: 0.84 },
];
const CHILD: { kind: Kind; w: number; h: number; d: number }[] = [
  { kind: "incisor", w: 0.66, h: 0.8, d: 0.36 },
  { kind: "incisor", w: 0.54, h: 0.74, d: 0.34 },
  { kind: "canine", w: 0.6, h: 0.82, d: 0.5 },
  { kind: "molar", w: 0.74, h: 0.6, d: 0.7 },
  { kind: "molar", w: 0.9, h: 0.6, d: 0.82 },
];

/** crown silhouettes (radius, height) turned on a lathe, then scaled per tooth */
const PROFILES: Record<Kind, [number, number][]> = {
  incisor: [[0, 0], [0.4, 0.02], [0.5, 0.25], [0.5, 0.6], [0.46, 0.88], [0.3, 0.98], [0, 1]],
  canine: [[0, 0], [0.42, 0.03], [0.5, 0.3], [0.44, 0.66], [0.26, 0.92], [0.08, 1.04], [0, 1.06]],
  premolar: [[0, 0], [0.42, 0.03], [0.5, 0.28], [0.5, 0.62], [0.42, 0.86], [0.22, 0.94], [0, 0.9]],
  molar: [[0, 0], [0.44, 0.03], [0.5, 0.25], [0.5, 0.62], [0.44, 0.84], [0.26, 0.92], [0, 0.86]],
};

const latheCache = new Map<Kind, THREE.LatheGeometry>();
const crownGeometry = (kind: Kind) => {
  if (!latheCache.has(kind)) {
    const pts = PROFILES[kind].map(([r, h]) => new THREE.Vector2(r, h));
    latheCache.set(kind, new THREE.LatheGeometry(pts, 32));
  }
  return latheCache.get(kind)!;
};

/** half arch from the midline (front) to the back, in the x>0 half; z is towards the viewer */
const archCurve = (scale: number) =>
  new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, 0, 3.1),
      new THREE.Vector3(1.35, 0, 2.6),
      new THREE.Vector3(2.35, 0, 1.3),
      new THREE.Vector3(2.85, 0, -0.4),
      new THREE.Vector3(3.05, 0, -2.4),
    ].map((v) => v.multiplyScalar(scale)),
  );

interface ToothSlot {
  number: string;
  kind: Kind;
  size: { w: number; h: number; d: number };
  position: THREE.Vector3;
  angle: number; // rotation around Y so the crown width follows the arch
  upper: boolean;
}

/** FDI layout: q1 upper-right, q2 upper-left, q3 lower-left, q4 lower-right (patient's sides; viewer faces the patient). */
function layout(child: boolean): ToothSlot[] {
  const table = child ? CHILD : ADULT;
  const quads = child ? [5, 6, 7, 8] : [1, 2, 3, 4];
  const curve = archCurve(child ? 0.78 : 1);
  const length = curve.getLength();
  const gap = 0.05;
  const slots: ToothSlot[] = [];

  quads.forEach((q, qi) => {
    const upper = qi < 2;
    const side = qi === 0 || qi === 3 ? -1 : 1; // patient's right is the viewer's left
    let along = gap / 2;
    table.forEach((t, i) => {
      const centre = along + t.w / 2;
      along += t.w + gap;
      const u = Math.min(centre / length, 1);
      const p = curve.getPointAt(u);
      const tan = curve.getTangentAt(u);
      // upper arch a touch wider so the upper incisors sit in front (overjet); bite slightly open
      const spread = upper ? 1.04 : 1;
      const position = new THREE.Vector3(p.x * side * spread, upper ? 0.62 : -0.62, p.z * spread);
      const angle = Math.atan2(-tan.z, tan.x * side);
      slots.push({ number: `${q}${i + 1}`, kind: t.kind, size: t, position, angle, upper });
    });
  });
  return slots;
}

function labelSprite(text: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgba(15,23,42,0.75)";
  ctx.beginPath();
  ctx.arc(32, 32, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = "bold 26px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 32, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.set(0.42, 0.42, 1);
  sprite.renderOrder = 10;
  return sprite;
}

/** horseshoe of gum under one arch */
function gumMesh(child: boolean, upper: boolean) {
  const half = archCurve(child ? 0.78 : 1).getSpacedPoints(40);
  const pts = [...half.slice().reverse().map((p) => new THREE.Vector3(-p.x, 0, p.z)), ...half.slice(1)];
  const path = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(path, 120, child ? 0.42 : 0.52, 16, false);
  const mat = new THREE.MeshStandardMaterial({ color: "#e8858f", roughness: 0.55, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(1, 0.75, 1);
  mesh.position.y = upper ? 1.25 : -1.25;
  if (upper) mesh.scale.x = mesh.scale.z = 1.04;
  return mesh;
}

type View = "front" | "top" | "bottom" | "side";

const CAMERA: Record<View, [number, number, number]> = {
  front: [0, 1.2, 12],
  top: [0, -11, 2.5], // الفك العلوي: seen from below
  bottom: [0, 11, 2.5], // الفك السفلي: seen from above
  side: [10, 1.5, 2],
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function Teeth3D({ records, plans }: { records: TreatmentRecord[] | undefined; plans?: TreatmentPlan[] | undefined }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const statuses = useMemo(() => toothStatuses(records ?? [], plans ?? []), [records, plans]);
  const hasChildTeeth = useMemo(() => [...statuses.keys()].some((t) => +t[0] >= 5), [statuses]);
  const hasAdultTeeth = useMemo(() => [...statuses.keys()].some((t) => +t[0] <= 4), [statuses]);
  const [child, setChild] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [showLabels, setShowLabels] = useState(true);
  const viewRef = useRef<(v: View) => void>(() => {});
  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selected;

  // A child whose records are all primary teeth opens on the child chart.
  useEffect(() => {
    if (hasChildTeeth && !hasAdultTeeth) setChild(true);
  }, [hasChildTeeth, hasAdultTeeth]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(...CAMERA.front);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 5;
    controls.maxDistance = 20;
    controls.target.set(0, 0, 0.6);

    scene.add(new THREE.HemisphereLight("#ffffff", "#9aa4b2", 1.1));
    const key = new THREE.DirectionalLight("#ffffff", 1.6);
    key.position.set(4, 8, 10);
    scene.add(key);
    const rim = new THREE.DirectionalLight("#cfe3ff", 0.6);
    rim.position.set(-6, -4, -6);
    scene.add(rim);

    // one group per jaw, so the occlusal views can hide the other jaw
    const upperJaw = new THREE.Group();
    const lowerJaw = new THREE.Group();
    scene.add(upperJaw, lowerJaw);
    upperJaw.add(gumMesh(child, true));
    lowerJaw.add(gumMesh(child, false));

    const teeth: THREE.Mesh[] = [];
    const labels: THREE.Sprite[] = [];
    for (const slot of layout(child)) {
      const info = statuses.get(slot.number);
      const status = info?.status ?? "healthy";
      const extracted = status === "extracted";
      const mat = new THREE.MeshPhysicalMaterial({
        color: TOOTH_STATUS[status].color,
        roughness: 0.28,
        clearcoat: 0.6,
        clearcoatRoughness: 0.3,
        transparent: extracted,
        opacity: extracted ? 0.18 : 1,
        depthWrite: !extracted,
      });
      const mesh = new THREE.Mesh(crownGeometry(slot.kind), mat);
      mesh.scale.set(slot.size.w, slot.size.h, slot.size.d);
      mesh.position.copy(slot.position);
      mesh.rotation.order = "YXZ"; // flip first, then turn along the arch
      mesh.rotation.y = slot.angle;
      if (slot.upper) mesh.rotation.x = Math.PI; // upper crowns point down
      // crowns grow away from the gum: lathe starts at y=0, so shift the base to the gum line
      mesh.position.y += slot.upper ? 0.55 : -0.55;
      mesh.userData = { number: slot.number, status };
      (slot.upper ? upperJaw : lowerJaw).add(mesh);
      teeth.push(mesh);

      const label = labelSprite(slot.number);
      const outward = new THREE.Vector3(slot.position.x, 0, slot.position.z).normalize().multiplyScalar(0.75);
      label.position.set(slot.position.x + outward.x, slot.upper ? 2.15 : -2.15, slot.position.z + outward.z);
      label.visible = showLabelsRef.current;
      (slot.upper ? upperJaw : lowerJaw).add(label);
      labels.push(label);
    }

    const resize = () => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    resize();

    // click / hover picking
    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downAt: { x: number; y: number } | null = null;
    const pick = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(pointer, camera);
      return ray.intersectObjects(teeth.filter((t) => t.parent?.visible))[0]?.object as THREE.Mesh | undefined;
    };
    let hovered: THREE.Mesh | undefined;
    const onMove = (e: PointerEvent) => {
      const hit = pick(e);
      if (hit !== hovered) {
        hovered = hit;
        renderer.domElement.style.cursor = hit ? "pointer" : "grab";
      }
    };
    const onDown = (e: PointerEvent) => (downAt = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      // a drag rotates the view; only a click selects
      if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) return;
      const hit = pick(e);
      setSelected(hit ? (hit.userData.number as string) : null);
    };
    labelsRef.current = labels;
    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);

    // camera presets, animated
    let flyTo: THREE.Vector3 | null = null;
    viewRef.current = (v) => {
      flyTo = new THREE.Vector3(...CAMERA[v]);
      upperJaw.visible = v !== "bottom";
      lowerJaw.visible = v !== "top";
    };
    controls.addEventListener("start", () => (flyTo = null));

    let frame = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      frame = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      if (flyTo) {
        camera.position.lerp(flyTo, 0.12);
        if (camera.position.distanceTo(flyTo) < 0.02) flyTo = null;
      }
      for (const m of teeth) {
        const mat = m.material as THREE.MeshPhysicalMaterial;
        const isSel = m.userData.number === selectedRef.current;
        const isHover = m === hovered;
        mat.emissive.set(isSel ? "#38bdf8" : isHover ? "#64748b" : "#000000");
        mat.emissiveIntensity = isSel ? 0.45 + Math.sin(t * 4) * 0.15 : isHover ? 0.25 : 0;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => {
            (m as THREE.SpriteMaterial).map?.dispose();
            m.dispose();
          });
          if (o instanceof THREE.Mesh && ![...latheCache.values()].includes(o.geometry as THREE.LatheGeometry)) o.geometry.dispose();
        }
      });
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, [child, statuses]);

  const labelsRef = useRef<THREE.Sprite[]>([]);
  const showLabelsRef = useRef(showLabels);
  useEffect(() => {
    showLabelsRef.current = showLabels;
    labelsRef.current.forEach((l) => (l.visible = showLabels));
  }, [showLabels]);

  const info = selected ? statuses.get(selected) : undefined;
  const counts = useMemo(() => {
    const c: Partial<Record<ToothStatus, number>> = {};
    for (const [t, i] of statuses) if ((+t[0] >= 5) === child) c[i.status] = (c[i.status] ?? 0) + 1;
    return c;
  }, [statuses, child]);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="relative overflow-hidden rounded-xl border bg-gradient-to-b from-slate-50 to-slate-200 dark:from-slate-900 dark:to-slate-950">
        <div ref={mountRef} className="h-[420px] w-full touch-none" />
        <div className="absolute top-2 inset-x-2 flex flex-wrap items-start justify-between gap-1 pointer-events-none [&>*]:pointer-events-auto">
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant={child ? "outline" : "default"} className="h-7 text-xs" onClick={() => { setChild(false); setSelected(null); }}>
            أسنان دائمة
          </Button>
          <Button size="sm" variant={child ? "default" : "outline"} className="h-7 text-xs" onClick={() => { setChild(true); setSelected(null); }}>
            أسنان لبنية
          </Button>
        </div>
        <div className="flex flex-wrap gap-1">
          {([["front", "أمامي"], ["side", "جانبي"], ["top", "الفك العلوي"], ["bottom", "الفك السفلي"]] as [View, string][]).map(([v, label]) => (
            <Button key={v} size="sm" variant="secondary" className="h-7 text-xs" onClick={() => viewRef.current(v)}>
              {label}
            </Button>
          ))}
          <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={() => setShowLabels((s) => !s)}>
            {showLabels ? "إخفاء الأرقام" : "إظهار الأرقام"}
          </Button>
        </div>
        </div>
        <div className="absolute bottom-2 inset-x-2 flex flex-wrap justify-center gap-2 text-xs">
          {(Object.keys(TOOTH_STATUS) as ToothStatus[]).map((s) => (
            <span key={s} className="flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5 shadow-sm">
              <span className="h-3 w-3 rounded-full border" style={{ background: TOOTH_STATUS[s].color, opacity: s === "extracted" ? 0.5 : 1 }} />
              {TOOTH_STATUS[s].label}
              {s !== "healthy" && counts[s] ? <span className="text-muted-foreground">({counts[s]})</span> : null}
            </span>
          ))}
        </div>
      </div>

      <div className="rounded-xl border p-3 text-sm max-h-[420px] overflow-y-auto">
        {!selected ? (
          <p className="text-muted-foreground text-center py-8">اضغط على سن لعرض تاريخه العلاجي. اسحب لتدوير الفك، واستخدم عجلة الفأرة للتكبير.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-lg font-bold">السن {selected}</span>
              <Badge style={{ background: TOOTH_STATUS[info?.status ?? "healthy"].color, color: info?.status === "healthy" || !info ? "#111" : "#fff" }}>
                {TOOTH_STATUS[info?.status ?? "healthy"].label}
              </Badge>
            </div>
            {!info || (info.records.length === 0 && info.plans.length === 0) ? (
              <p className="text-muted-foreground">لا توجد علاجات مسجلة لهذا السن.</p>
            ) : (
              <>
                {info.plans.map((p) => (
                  <div key={p.id} className="rounded-lg border border-violet-200 bg-violet-50 p-2 dark:border-violet-900 dark:bg-violet-950/40">
                    <div className="font-medium">{p.treatment?.name} — {p.sub_treatment?.name}</div>
                    <div className="text-xs text-violet-700 dark:text-violet-300">خطة علاج لم تُنفذ بعد</div>
                  </div>
                ))}
                {info.records.map((r) => (
                  <div key={r.id} className="rounded-lg border p-2">
                    <div className="flex justify-between gap-2">
                      <span className="font-medium">{r.treatment?.name} — {r.sub_treatment?.name}</span>
                      <span className={r.is_completed ? "text-green-600 text-xs" : "text-amber-600 text-xs"}>{r.is_completed ? "مكتمل" : "غير مكتمل"}</span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(r.performed_at ?? r.created_at).toLocaleDateString("en-GB")}
                      {r.appointment?.doctor?.full_name && ` · د. ${r.appointment.doctor.full_name}`}
                    </div>
                    {r.executed_steps && r.executed_steps.length > 0 && (
                      <div className="text-xs mt-1">الخطوات: {r.executed_steps.join("، ")}</div>
                    )}
                    {r.treatment_notes && <div className="text-xs mt-1 whitespace-pre-wrap text-muted-foreground">{r.treatment_notes}</div>}
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
