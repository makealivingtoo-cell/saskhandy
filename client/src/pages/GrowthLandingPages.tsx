import { clarityPilotEnabled } from "@/components/ClarityPilot";
import { trackGrowth } from "@/lib/growthAnalytics";
import { useEffect } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { ArrowRight, Hammer } from "lucide-react";
import { saveRequestStart } from "@/lib/requestDraft";
import { useAuth } from "@/_core/hooks/useAuth";

type GrowthPage={slug:string;name:string;title:string;desc:string;intro:string;professional?:boolean;sections:string[][];links:string[][]};
const pages:GrowthPage[]=[
  {
    "slug": "snow-removal-saskatoon",
    "name": "SnowRemovalPage",
    "title": "Snow Removal in Saskatoon",
    "desc": "Request local help clearing your Saskatoon driveway, sidewalks or steps. Compare snow removal quotes, confirm availability and agree on the work before hiring.",
    "intro": "When snow piles up, clear access to your home matters. Share the areas you need cleared, your preferred timing and whether you want one visit or regular help. Available local professionals can respond with quotes.",
    "sections": [
      [
        "What to include in your request",
        "Specify driveway size, sidewalk length, steps, parking access and where snow can be piled. Mention ice, packed snow and any accessibility needs. For ongoing clearing, agree on the snowfall threshold and timing separately with the provider."
      ],
      [
        "What affects the quote?",
        "Area, snowfall depth, ice, travel, equipment and whether de-icing or snow hauling is included can change the cost. Compare the same scope across quotes. No fixed rate or arrival time is promised."
      ],
      [
        "Before you choose",
        "Confirm availability after a snowfall, who supplies de-icer, and whether the quote covers sidewalks as well as the driveway. Check the current City of Saskatoon sidewalk-clearing requirements separately."
      ]
    ],
    "links": [
      [
        "/saskatoon-handyman-services",
        "Saskatoon handyman services"
      ],
      [
        "/property-maintenance-saskatoon",
        "Property maintenance"
      ],
      [
        "/blog/snow-removal-quote-checklist-saskatoon",
        "Snow removal quote checklist"
      ]
    ]
  },
  {
    "slug": "furniture-assembly-saskatoon",
    "name": "FurnitureAssemblyLocalPage",
    "title": "Furniture Assembly in Saskatoon",
    "desc": "Need a bed, desk, dresser or flat-pack furniture assembled in Saskatoon? Request local assembly quotes and compare profiles on SaskHandy.",
    "intro": "Whether you have just moved or ordered new furniture, describe what needs assembling and compare quotes from available local helpers. You can request assistance for one item or several pieces.",
    "sections": [
      [
        "Share the product details",
        "Include the brand, model, quantity, instruction link and whether boxes are already in the right room. Mention stairs, missing parts, heavy items or wall anchoring requirements."
      ],
      [
        "Compare assembly quotes",
        "Ask whether unpacking, assembly, hardware, moving the assembled item, packaging cleanup and manufacturer-required anchoring are included. The price depends on the size, complexity and quantity."
      ],
      [
        "Plan a safe setup",
        "Follow manufacturer guidance for anchoring tall furniture and ask the professional to confirm the wall type and correct hardware. Arrange additional lifting help for heavy items if needed."
      ]
    ],
    "links": [
      [
        "/ikea-furniture-assembly-saskatoon",
        "IKEA assembly"
      ],
      [
        "/wayfair-furniture-assembler-saskatoon",
        "Wayfair assembly"
      ],
      [
        "/tv-mounting-saskatoon",
        "TV mounting"
      ],
      [
        "/saskatoon-handyman-services",
        "Saskatoon handyman services"
      ]
    ]
  },
  {
    "slug": "property-maintenance-saskatoon",
    "name": "PropertyMaintenancePage",
    "title": "Property Maintenance in Saskatoon",
    "desc": "Request local help with rental turnover, small repairs and seasonal property maintenance in Saskatoon. Compare quotes and clarify scope before choosing.",
    "intro": "Landlords, property managers and homeowners can describe maintenance tasks in one place. Share the work required, access arrangements and timing so available independent professionals can quote.",
    "sections": [
      [
        "Rental turnover and ongoing upkeep",
        "List drywall patches, paint touch-ups, door hardware, furniture assembly, caulking, yard cleanup and other practical tasks. Separate urgent repairs from planned improvements."
      ],
      [
        "Make each request easier to quote",
        "Provide photos without tenant personal information, unit access instructions only after choosing a professional, materials, completion deadline and whether disposal or cleanup is required."
      ],
      [
        "Agree on qualifications and repeat work",
        "Check insurance and relevant licences yourself where needed. Regulated electrical, plumbing and other work must be performed by appropriately qualified providers. Arrange repeat visits and costs explicitly; a request is not an automatic recurring contract."
      ]
    ],
    "links": [
      [
        "/drywall-repair-and-patching-saskatoon",
        "Drywall repair"
      ],
      [
        "/snow-removal-saskatoon",
        "Snow removal"
      ],
      [
        "/furniture-assembly-saskatoon",
        "Furniture assembly"
      ],
      [
        "/saskatoon-handyman-services",
        "All local services"
      ]
    ]
  },
  {
    "slug": "house-cleaning-saskatoon",
    "name": "HouseCleaningLocalPage",
    "title": "House Cleaning Help in Saskatoon",
    "desc": "Request local cleaning help for move-in, move-out or everyday home cleaning in Saskatoon. Compare available quotes and confirm what is included.",
    "intro": "Need help preparing for guests, moving out or getting a home ready for a new tenant? Describe the rooms, condition and preferred timing so available helpers can review your request.",
    "sections": [
      [
        "Describe the cleaning scope",
        "List rooms, bathrooms, floor types and any extras such as inside appliances, cabinets or windows. Mention pets, access and whether you supply products and equipment."
      ],
      [
        "Compare like-for-like quotes",
        "Ask if the price is hourly or for the agreed scope, whether supplies and travel are included, and how additional work is approved. Availability and pricing depend on individual providers."
      ],
      [
        "Prepare for the visit",
        "Secure valuables, share any product sensitivities and agree on access and cleanup expectations. Specialist remediation, hazardous materials and biohazards require appropriate qualified services."
      ]
    ],
    "links": [
      [
        "/property-maintenance-saskatoon",
        "Rental property maintenance"
      ],
      [
        "/saskatoon-handyman-services",
        "Local home services"
      ]
    ]
  },
  {
    "slug": "handyman-jobs-saskatoon",
    "name": "HandymanJobsLocalPage",
    "professional": true,
    "title": "Find Handyman Work in Saskatoon",
    "desc": "Join SaskHandy as an independent local professional, complete your profile and ID review, browse available requests and submit your own quotes.",
    "intro": "You've got the skills. Put them to work. SaskHandy connects independent helpers and home-service professionals with people who need practical help in Saskatoon. Choose suitable requests and set your own quotes; work and earnings are not guaranteed.",
    "sections": [
      [
        "Get your profile ready",
        "Register as a professional, list the skills you actually offer, add your service area and complete email verification and ID Name Matched approval before bidding. Add insurance, qualifications and experience where relevant."
      ],
      [
        "Choose work that fits",
        "Browse available jobs, read the scope, ask questions and submit a quote only for work you can safely and legally perform. Confirm your availability and materials before agreeing. Demand varies and there may be no current requests."
      ],
      [
        "Build your own business",
        "Use your profile, clear quotes and reliable communication to build customer trust. SaskHandy is a marketplace, not an employer or a guarantee of income. Review applicable fees and payment terms before accepting work."
      ]
    ],
    "links": [
      [
        "/open-jobs-saskatoon",
        "Browse open requests"
      ],
      [
        "/handyman-quote-builder",
        "Quick Quotes for your own customers"
      ],
      [
        "/blog/finding-handyman-customers-saskatoon",
        "Finding local customers"
      ],
      [
        "/terms",
        "Marketplace terms"
      ]
    ]
  },
  {
    "slug": "handyman-quote-builder",
    "name": "QuoteBuilderLandingPage",
    "professional": true,
    "title": "Quick Quotes for Independent Handymen",
    "desc": "Create and share professional quotes with your own customers using SaskHandy. Organize scope, line items, taxes where applicable and customer approval.",
    "intro": "You don't have to wait for a marketplace job to use SaskHandy. Quick Quotes lets professionals prepare clear quotes for their own customers and keep the scope, approval and payment workflow organized.",
    "sections": [
      [
        "Build a clear quote",
        "Include customer-approved scope, line items, materials, labour, exclusions, applicable taxes, expiry and payment terms. Confirm your own tax obligations before adding tax."
      ],
      [
        "Share and manage the quote",
        "Send your customer the quote link to review. Track quote status and use the payment workflow where available. Do not start work based on an unconfirmed payment."
      ],
      [
        "Know the costs",
        "Review the fees displayed in the quote workflow before sending. Marketplace referrals and your own customer quotes can have different fees. Payment processing and platform fees may apply; no promise of free transactions."
      ]
    ],
    "links": [
      [
        "/handyman-jobs-saskatoon",
        "Find local handyman work"
      ],
      [
        "/blog/finding-handyman-customers-saskatoon",
        "Find your own customers"
      ],
      [
        "/terms",
        "Terms and fees"
      ]
    ]
  }
];
function GrowthLanding({slug}:{slug:string}){
 const page=pages.find(p=>p.slug===slug)!;
 // Leave the pilot document before showing any other route.
 const NavLink = clarityPilotEnabled && slug === "snow-removal-saskatoon" ? "a" : Link;
 const {isAuthenticated,user}=useAuth();
 const href=page.professional?(isAuthenticated&&user?.userType==="handyman"?"/handyman/dashboard":"/sign-up?role=handyman"):(isAuthenticated&&user?.userType==="homeowner"?"/post-job":"/sign-up");
 const cta=page.professional?(isAuthenticated&&user?.userType==="handyman"?"Open professional dashboard":"Join as a professional"):"Request local help";
 useEffect(()=>{
  const url="https://saskhandy.com/"+page.slug;
  const oldTitle=document.title;document.title=page.title+" | SaskHandy";
  const restore:(()=>void)[]=[];
  function setMeta(key:string,value:string,attr="name"){
   let el=document.head.querySelector<HTMLMetaElement>("meta["+attr+'="'+key+'"]');
   const previous=el?.getAttribute("content");if(!el){el=document.createElement("meta");el.setAttribute(attr,key);document.head.appendChild(el);}
   const node=el;node.content=value;restore.push(()=>{if(previous==null)node.remove();else node.content=previous;});
  }
  setMeta("description",page.desc);setMeta("robots","index, follow, max-image-preview:large");
  setMeta("og:title",document.title,"property");setMeta("og:description",page.desc,"property");setMeta("og:url",url,"property");setMeta("og:type","website","property");
  setMeta("twitter:title",document.title);setMeta("twitter:description",page.desc);
  let canonical=document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  const previous=canonical?.getAttribute("href");if(!canonical){canonical=document.createElement("link");canonical.rel="canonical";document.head.appendChild(canonical);}const node=canonical;node.href=url;
  const schema=document.createElement("script");schema.type="application/ld+json";schema.textContent=JSON.stringify({"@context":"https://schema.org","@type":"BreadcrumbList",itemListElement:[{"@type":"ListItem",position:1,name:"Home",item:"https://saskhandy.com/"},{"@type":"ListItem",position:2,name:page.title,item:url}]});document.head.appendChild(schema);
  return()=>{restore.reverse().forEach(fn=>fn());if(previous==null)node.remove();else node.href=previous;schema.remove();document.title=oldTitle;};
 },[page]);
 const action=()=>{if(!page.professional){if(href==="/sign-up")saveRequestStart("");trackGrowth("job_request_start","homeowner");}};
 return <div className="min-h-screen bg-white text-slate-900"><header className="border-b"><nav className="container flex items-center justify-between gap-3 py-4"><NavLink href="/" className="flex items-center gap-2 font-bold text-lg"><Hammer className="text-emerald-700"/>SaskHandy</NavLink><NavLink href={page.professional?"/saskatoon-handyman-services":"/handyman-jobs-saskatoon"} className="text-sm text-emerald-800 underline">{page.professional?"Need help?":"Offer your skills"}</NavLink></nav></header><main>
 <div className="bg-emerald-50/60"><div className="container max-w-4xl py-12 md:py-20"><nav aria-label="Breadcrumb" className="mb-5 text-sm"><NavLink href="/" className="underline">Home</NavLink> / <span aria-current="page">{page.title}</span></nav><p className="font-semibold text-emerald-800">{page.professional?"For local professionals":"For people who need help"}</p><h1 className="mt-3 text-4xl md:text-5xl font-bold tracking-tight">{page.title}</h1><p className="mt-5 text-lg leading-8 text-slate-700">{page.intro}</p><Button asChild size="lg" className="mt-7 bg-emerald-800 hover:bg-emerald-900"><NavLink href={href} onClick={action}>{cta}<ArrowRight className="ml-2 h-4 w-4"/></NavLink></Button><p className="mt-3 text-sm text-slate-600">{page.professional?"Independent marketplace. No guaranteed jobs.":"Requests are free to start. Quotes depend on available professionals."}</p></div></div>
 <div className="container max-w-4xl space-y-9 py-12">{page.sections.map(([heading,paragraph])=><section key={heading}><h2 className="text-2xl font-bold">{heading}</h2><p className="mt-3 leading-8 text-slate-700">{paragraph}</p></section>)}<section><h2 className="text-2xl font-bold">Explore more on SaskHandy</h2><div className="mt-4 flex flex-wrap gap-3">{page.links.map(([url,label])=><NavLink key={url} href={url} className="rounded-full border px-4 py-2 text-sm text-emerald-800 hover:bg-emerald-50">{label}</NavLink>)}</div></section><Button asChild size="lg" className="bg-emerald-800 hover:bg-emerald-900"><NavLink href={href} onClick={action}>{cta}<ArrowRight className="ml-2 h-4 w-4"/></NavLink></Button></div>
 </main><footer className="border-t"><div className="container py-6 text-sm flex flex-wrap gap-5"><NavLink href="/about">About</NavLink><NavLink href="/blog">Guides</NavLink><NavLink href="/privacy">Privacy</NavLink><NavLink href="/terms">Terms</NavLink><a href="mailto:support@saskhandy.com">Support</a></div></footer></div>;
}
export function SnowRemovalPage(){return <GrowthLanding slug="snow-removal-saskatoon"/>;}
export function FurnitureAssemblyLocalPage(){return <GrowthLanding slug="furniture-assembly-saskatoon"/>;}
export function PropertyMaintenancePage(){return <GrowthLanding slug="property-maintenance-saskatoon"/>;}
export function HouseCleaningLocalPage(){return <GrowthLanding slug="house-cleaning-saskatoon"/>;}
export function HandymanJobsLocalPage(){return <GrowthLanding slug="handyman-jobs-saskatoon"/>;}
export function QuoteBuilderLandingPage(){return <GrowthLanding slug="handyman-quote-builder"/>;}
