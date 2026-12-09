import KanbanPage from "@/components/workspace/KanbanPage";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <KanbanPage params={params} />;
}
