import MemberProfilePage from "@/components/workspace/MemberProfilePage";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <MemberProfilePage params={params} />;
}
