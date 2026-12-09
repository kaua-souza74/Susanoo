import CustomizeStudio from "@/components/workspace/CustomizeStudio";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CustomizeStudio params={params} />;
}
