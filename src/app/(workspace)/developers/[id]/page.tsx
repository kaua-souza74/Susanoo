import ClientDevelopersGate from "@/components/workspace/ClientDevelopersGate";
import DeveloperDetailPage from "@/components/workspace/DeveloperDetailPage";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ClientDevelopersGate><DeveloperDetailPage params={params} /></ClientDevelopersGate>;
}
