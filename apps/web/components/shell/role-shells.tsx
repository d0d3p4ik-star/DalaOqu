"use client";
import {
  BarChart3,
  BookOpen,
  Building2,
  ClipboardList,
  FilePlus2,
  GraduationCap,
  KeyRound,
  LayoutGrid,
  ListChecks,
  MonitorPlay,
  ScrollText,
  Settings,
  Sparkles,
  SquarePen,
  Trophy,
  Users,
  BadgeCheck,
  Activity,
} from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { Alert } from "@/components/ui/misc";
import { AppShell, type ShellUser } from "./app-shell";

export function AdminShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const t = useT();
  return (
    <AppShell
      areaLabel={t("nav.controlCenter")}
      user={user}
      sections={[
        {
          items: [{ href: "/admin", label: t("nav.overview"), icon: LayoutGrid, exact: true }],
        },
        {
          title: t("nav.sectionPlatform"),
          items: [
            { href: "/admin/schools", label: t("nav.schools"), icon: Building2 },
            { href: "/admin/teachers", label: t("nav.teachers"), icon: Users },
            { href: "/admin/students", label: t("nav.students"), icon: GraduationCap },
          ],
        },
        {
          title: t("nav.sectionGovernance"),
          items: [
            { href: "/admin/access-keys", label: t("nav.accessKeys"), icon: KeyRound },
            { href: "/admin/licenses", label: t("nav.licenses"), icon: BadgeCheck },
            { href: "/admin/audit", label: t("nav.auditLogs"), icon: ScrollText },
            { href: "/admin/settings", label: t("nav.platformSettings"), icon: Settings },
          ],
        },
      ]}
    >
      {children}
    </AppShell>
  );
}

export function TeacherShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const t = useT();
  const readOnly = user.schoolStatus && user.schoolStatus !== "ACTIVE";
  return (
    <AppShell
      areaLabel={t("nav.teacherArea")}
      user={user}
      banner={
        readOnly ? (
          <div className="mx-auto max-w-[1280px] px-5 pt-5 lg:px-9">
            <Alert tone="warning">{t("errors.SCHOOL_SUSPENDED")}</Alert>
          </div>
        ) : null
      }
      sections={[
        { items: [{ href: "/teacher", label: t("nav.overview"), icon: LayoutGrid, exact: true }] },
        {
          title: t("nav.sectionTeaching"),
          items: [
            { href: "/teacher/classes", label: t("nav.classes"), icon: Users },
            { href: "/teacher/problems", label: t("nav.problemLibrary"), icon: BookOpen, exact: true },
            { href: "/teacher/problems/new", label: t("nav.problemCreator"), icon: SquarePen },
            { href: "/teacher/ai", label: t("nav.aiGenerator"), icon: Sparkles },
          ],
        },
        {
          title: t("nav.sectionExams"),
          items: [
            { href: "/teacher/assessments", label: t("nav.assessments"), icon: ClipboardList, exact: true },
            { href: "/teacher/assessments/new", label: t("nav.createAssessment"), icon: FilePlus2 },
            { href: "/teacher/rooms", label: t("nav.liveRooms"), icon: MonitorPlay },
            { href: "/teacher/submissions", label: t("nav.submissions"), icon: ListChecks },
          ],
        },
        {
          title: t("nav.sectionReports"),
          items: [
            { href: "/teacher/results", label: t("nav.results"), icon: Trophy },
            { href: "/teacher/analytics", label: t("nav.analytics"), icon: BarChart3 },
            { href: "/teacher/settings", label: t("nav.settings"), icon: Settings },
          ],
        },
      ]}
    >
      {children}
    </AppShell>
  );
}

export function StudentShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const t = useT();
  return (
    <AppShell
      areaLabel={t("nav.studentArea")}
      user={user}
      sections={[
        {
          items: [
            { href: "/student", label: t("nav.dashboard"), icon: LayoutGrid, exact: true },
            { href: "/student/exams", label: t("nav.myExams"), icon: Activity },
          ],
        },
      ]}
    >
      {children}
    </AppShell>
  );
}
