import Navbar from "@/components/Navbar";
import Hero from "@/components/Hero";
import Marquee from "@/components/Marquee";
import About from "@/components/About";
import Programs from "@/components/Programs";
import Coach from "@/components/Coach";
import Plans from "@/components/Plans";
import JoinForm from "@/components/features/JoinForm";
import WeightGain from "@/components/features/WeightGain";
import Shop from "@/components/features/Shop";
import Gallery from "@/components/Gallery";
import MessageGym from "@/components/features/MessageGym";
import Visit from "@/components/Visit";
import JoinCTA from "@/components/JoinCTA";
import Footer from "@/components/Footer";
import MobileNav from "@/components/MobileNav";
import HashScroll from "@/components/HashScroll";
import type { Metadata } from "next";
import { getContent, getGallery, getProducts } from "@/lib/content-server";
import { openGraph } from "@/lib/seo";

// Re-built when the admin saves content (see /api/revalidate), and at least every 10 minutes.
export const revalidate = 600;

/** Link previews show the top-banner photo the admin chose. */
export async function generateMetadata(): Promise<Metadata> {
  const c = await getContent();
  return { openGraph: { ...openGraph, images: [{ url: c.hero.image || "/images/hero.jpg", alt: c.gym.name }] } };
}

export default async function Home() {
  const [c, products, photos] = await Promise.all([getContent(), getProducts(), getGallery()]);
  return (
    <>
      <Navbar />
      <main>
        <Hero c={c.hero} address={c.gym.address} diet={c.diet} />
        <Marquee words={c.marquee} />
        <About c={c.about} />
        <Programs c={c.programs} />
        <Coach c={c.coach} gym={c.gym} />
        <Gallery instagramHandle={c.gym.instagramHandle} photos={photos} />
        <Plans c={c.plans} email={c.gym.email} />
        <JoinForm plans={c.plans} gymName={c.gym.name} />
        {c.diet.enabled && <WeightGain c={c.diet} />}
        <Shop products={products} preview />
        <MessageGym gym={c.gym} />
        <Visit gym={c.gym} />
        <JoinCTA c={c.joinCta} />
      </main>
      <Footer gym={c.gym} />
      <MobileNav />
      <HashScroll />
    </>
  );
}
