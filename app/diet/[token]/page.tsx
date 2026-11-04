import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import DietView from "@/components/diet/DietView";
import { getContent } from "@/lib/content-server";

export const metadata: Metadata = { title: "Diet plan – Kesh Fitness", robots: { index: false } };

export default async function DietPage({ params }: { params: { token: string } }) {
  const c = await getContent();
  return (
    <>
      <Navbar solid />
      <main className="container-x pb-16 pt-24 md:pt-32 print:p-0">
        <DietView token={params.token} gym={c.gym} diet={c.diet} />
      </main>
    </>
  );
}
