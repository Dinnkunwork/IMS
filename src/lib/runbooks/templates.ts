import { RunbookCategory } from "@prisma/client";

export interface RunbookTemplateDef {
  slug: string;
  title: string;
  category: RunbookCategory;
  tags: string[];
  contentMarkdown: string;
}

export const DEFAULT_RUNBOOK_TEMPLATES: RunbookTemplateDef[] = [
  {
    slug: "template-deployment-rollback",
    title: "Template SOP — Deployment & Rollback Aplikasi",
    category: RunbookCategory.DEPLOYMENT,
    tags: ["template", "deployment", "rollback"],
    contentMarkdown: `# SOP Deployment & Rollback — [Nama Aplikasi]

## 1. Prasyarat & Persiapan
- [ ] Ticket Change Request (CR) sudah disetujui
- [ ] Backup database & snapshot VM sebelum rilis selesai diverifikasi
- [ ] Maintenance window sudah diinformasikan ke stakeholder

## 2. Arsitektur Alur Rilis
\`\`\`mermaid
flowchart LR
  A[Pre-Check & Backup] --> B[Deploy Artifact]
  B --> C{Smoke Test OK?}
  C -- Ya --> D[Monitor 30 Menit]
  C -- Tidak --> E[Eksekusi Rollback]
\`\`\`

## 3. Langkah Deployment
\`\`\`bash
# 1. Masuk ke server aplikasi
ssh deploy@app-server.corp.local

# 2. Tarik versi terbaru dan restart service
cd /opt/app && git pull origin main
systemctl restart app-service
systemctl status app-service --no-pager
\`\`\`

## 4. Prosedur Rollback
1. Kembalikan tag/image ke rilis stabil sebelumnya.
2. Restore snapshot/dump database bila ada migrasi destruktif.
3. Verifikasi endpoint \`/health\` mengembalikan HTTP 200.
`,
  },
  {
    slug: "template-incident-troubleshooting",
    title: "Template SOP — Incident Troubleshooting",
    category: RunbookCategory.INCIDENT_TROUBLESHOOTING,
    tags: ["template", "incident", "troubleshooting"],
    contentMarkdown: `# Runbook Incident Troubleshooting — [Nama Layanan]

## 1. Gejala & Deteksi Awal
- Cek status layanan, log error terbaru, dan utilisasi CPU/RAM/Disk.

## 2. Perintah Diagnostik Cepat
\`\`\`bash
# Cek resource & disk penuh
df -h && free -h && uptime

# Cek log service 100 baris terakhir
journalctl -u nama-service -n 100 --no-pager
\`\`\`

## 3. Checklist Triase
- [ ] Pastikan konektivitas jaringan & port firewall terbuka
- [ ] Pastikan sertifikat SSL/TLS belum kadaluarsa
- [ ] Pastikan koneksi database & pool tidak jenuh

## 4. Eskalasi
| Level | PIC / Tim | SLA Respons |
| :--- | :--- | :--- |
| L1 | Operator / Helpdesk | 15 Menit |
| L2 | Infra Engineer | 30 Menit |
| L3 | Vendor / Principal | 2 Jam |
`,
  },
  {
    slug: "template-backup-restore",
    title: "Template SOP — Backup & Restore",
    category: RunbookCategory.BACKUP_RESTORE,
    tags: ["template", "backup", "restore"],
    contentMarkdown: `# SOP Backup & Restore — [Nama Sistem]

## 1. Jadwal & Retensi Backup
- **Harian:** 02:00 WIB (Retensi 14 hari)
- **Mingguan:** Minggu 03:00 WIB (Retensi 4 minggu)
- **Offsite / Immutable:** Mirror ke NAS / MinIO sekunder

## 2. Verifikasi & Restore Database
\`\`\`bash
# Contoh restore PostgreSQL custom dump
pg_restore -h localhost -U postgres -d target_db --clean --if-exists backup.dump
\`\`\`

## 3. Checklist Uji Restore Berkala
- [ ] Restore ke lingkungan Staging/DR berhasil tanpa error
- [ ] Integritas jumlah baris & checksum file terverifikasi
- [ ] Catat durasi aktual (RTO) pada log revisi runbook ini
`,
  },
  {
    slug: "template-disaster-recovery",
    title: "Template SOP — Disaster Recovery Plan (DRP)",
    category: RunbookCategory.DISASTER_RECOVERY,
    tags: ["template", "drp", "failover"],
    contentMarkdown: `# Disaster Recovery Plan (DRP) — [Nama Sistem]

## 1. Target Pemulihan
- **RTO (Recovery Time Objective):** 2 Jam
- **RPO (Recovery Point Objective):** 15 Menit

## 2. Alur Failover DC → DR
\`\`\`mermaid
flowchart TD
  DC[DC Utama Gangguan] --> DEC[Keputusan Deklarasi DR]
  DEC --> DB[Promote DB Replica di Site DR]
  DB --> DNS[Update DNS / Firewall NAT ke Site DR]
  DNS --> VER[Verifikasi Layanan & Aplikasi]
\`\`\`

## 3. Langkah Failover & Failback
- [ ] Validasi status replikasi terakhir di Site DR
- [ ] Aktifkan firewall policy & NAT Site DR
- [ ] Informasikan status pemulihan ke manajemen
`,
  },
  {
    slug: "template-maintenance-sop",
    title: "Template SOP — Maintenance & Patching Berkala",
    category: RunbookCategory.MAINTENANCE_SOP,
    tags: ["template", "maintenance", "patching"],
    contentMarkdown: `# SOP Maintenance & Patching — [Nama Aset / Cluster]

## 1. Ruang Lingkup
- OS security patching, firmware upgrade (BIOS/iDRAC/iLO/Switch/Firewall), dan pembersihan log.

## 2. Checklist Eksekusi
- [ ] Backup konfigurasi & snapshot VM sebelum patching
- [ ] Migrasi live VM keluar dari node (jika cluster HA)
- [ ] Terapkan patch & reboot terkontrol
- [ ] Verifikasi seluruh service kembali \`UP\` dan tidak ada alert kritis
`,
  },
];
