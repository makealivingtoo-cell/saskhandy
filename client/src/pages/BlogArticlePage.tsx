import { useEffect } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { saveRequestStart } from "@/lib/requestDraft";
import { trackGrowth } from "@/lib/growthAnalytics";
import { Button } from "@/components/ui/button";
import { ArrowRight, Calendar, Hammer } from "lucide-react";
import { Link, useParams } from "wouter";

type BlogArticle = {
  title: string;
  pageTitle: string;
  metaDescription: string;
  badge: string;
  intro: string;
  readTime: string;
  // Set these only to confirmed publication or substantive revision dates (YYYY-MM-DD).
  datePublished?: string;
  dateModified?: string;
  sections: {
    heading: string;
    paragraphs: string[];
  }[];
  relatedLinks: {
    href: string;
    label: string;
  }[];
};

const articles: Record<string, BlogArticle> = {
  "frozen-pipes-winter-prevention-saskatoon": {
    "title": "Frozen Pipes in Saskatoon: How to Prevent Them and Who to Call",
    "pageTitle": "Frozen Pipes in Saskatoon: How to Prevent Them and Who to Call | SaskHandy",
    "metaDescription": "Learn how to prevent frozen water pipes in Saskatoon, recognize winter water outages, decide when to call the City or a plumber, and plan repairs.",
    "badge": "Homeowner guide",
    "intro": "To help prevent frozen water pipes in a Saskatoon home, keep rooms containing plumbing warm, insulate exposed pipes in cold areas and repair unwanted drafts. If a tap stops working during a cold spell, compare it with the other cold-water taps in your home. A problem confined to one tap may indicate an indoor freeze. If the entire house loses running water, or you cannot locate the problem inside, call the City of Saskatoon at 306-975-2476. If you notice a leaking or split pipe, contact a licensed plumber promptly rather than trying to thaw it yourself.",
    "readTime": "4 min read",
    "datePublished": "2027-01-01",
    "sections": [
      {
        "heading": "Which pipes are most at risk in a Saskatchewan winter?",
        "paragraphs": [
          "Start with a walk through the heated parts of your house. Pay particular attention to plumbing in cabinets on outside walls, the plumbing near your basement water meter, and accessible pipes near unheated spaces or foundation walls. A room can feel comfortable while the space behind a cabinet is much colder.",
          "Make a list of accessible areas where you feel a persistent cold draft or see damaged pipe insulation. Note which rooms have previously had trouble with water flow in cold weather. These details are useful when planning preventive repairs; you do not need to open walls or enter an unsafe crawl space to investigate."
        ]
      },
      {
        "heading": "How to reduce the risk of frozen pipes",
        "paragraphs": [
          "Maintain reliable heating throughout the home. SaskEnergy’s October 8, 2026 winter heating guidance recommends keeping supply vents unobstructed and replacing worn window and door seals. Avoid lowering your thermostat so far that vulnerable spaces become cold. Where safe for children and pets, open cabinet doors around plumbing to allow room air to circulate.",
          "Have exposed cold-area water pipes assessed for suitable foam insulation if they are not already protected. Insulation alone cannot compensate for inadequate heat. Address cold air entering around nearby doors, windows or gaps in the building envelope, taking care not to obstruct required ventilation, combustion-air openings or drainage paths.",
          "For pipes concealed in walls, recurring freezes, damaged shut-off valves or proposed changes to the plumbing, consult a licensed plumber. Saskatoon’s plumbing permit guide distinguishes certain minor repairs from alterations that require permits; ask your contractor to confirm what applies. Leave electrical pipe-heating installations to appropriately qualified professionals."
        ]
      },
      {
        "heading": "No water in winter: City or plumber?",
        "paragraphs": [
          "One affected tap: check whether the problem is isolated to a single fixture or part of the home. If you suspect an indoor frozen pipe, look only in safe, visible areas for frost or leaks, and call a licensed plumber if you are unsure.",
          "Several or all taps affected: the issue could be within the home, in its supply connection or in the municipal system. Contact the City Customer Care Centre at the number above; it takes water outage reports around the clock. The City can investigate the connection and determine whether its portion is affected.",
          "Any sign of a leak: arrange urgent plumbing help. Do not use an open flame to thaw a pipe, and do not attempt thawing with any electrical device if water is present. Stay out of a flooded area where electricity could be a hazard. If water has damaged your home, notify your insurer promptly and arrange appropriate drying and assessment before cosmetic repairs."
        ]
      },
      {
        "heading": "Leaving Saskatoon for a winter trip?",
        "paragraphs": [
          "Know where your main water shut-off is and have a plumber explain how it operates if you are unfamiliar with it. Before leaving, ask about safely shutting off the supply and draining vulnerable plumbing for your particular system. Arrange daily home checks, including confirmation that the heating is working.",
          "The Insurance Bureau of Canada’s January 17, 2025 guidance notes that policies can impose conditions on heating and home checks during absences. Confirm your own insurer’s requirements before you leave rather than assuming that frozen-pipe damage will be covered."
        ]
      },
      {
        "heading": "Turn your prevention checklist into a repair request",
        "paragraphs": [
          "For a non-urgent job, describe the affected room, the accessible pipe locations, the condition of existing insulation and any nearby draft. Attach photos if you can take them safely. For example: “The basement is heated but there is a cold draft by the window near an exposed water pipe. Please assess the window seal and quote suitable draft-proofing.” Ask whether materials are included and whether the provider can identify work that needs a separate qualified trade.",
          "Once an immediate water problem has been addressed, SaskHandy is a local marketplace where you can post routine maintenance jobs, review profiles, compare available quotes and pay through the platform. Consider requesting help with weatherstripping or other suitable preventive home repairs before the next cold spell. For an active leak or water outage, contact the plumber or City directly rather than waiting for marketplace quotes."
        ]
      },
      {
        "heading": "Sources (checked January 1, 2027)",
        "paragraphs": [
          "City of Saskatoon, Frozen Pipes: https://www.saskatoon.ca/services-residents/power-water-sewer/drinking-water/frozen-pipes",
          "City of Saskatoon, Water Main Breaks & Repairs: https://www.saskatoon.ca/services-residents/power-water-sewer/drinking-water/water-main-breaks-repairs",
          "City of Saskatoon, Homeowner Plumbing Permit: https://www.saskatoon.ca/services-residents/homebuilding-renovations-improvements/project-guides/homeowner-plumbing-permit",
          "SaskEnergy, Five tips for keeping the heat in and your costs down (October 8, 2026): https://www.saskenergy.com/about-us/stories/five-tips-keeping-heat-and-your-costs-down",
          "Insurance Bureau of Canada, Does my insurance cover damage caused by extreme cold? (January 17, 2025): https://www.ibc.ca/news-insights/in-focus/does-my-insurance-cover-damage-caused-by-extreme-cold"
        ]
      }
    ],
    "relatedLinks": [
      {
        "href": "/property-maintenance-saskatoon",
        "label": "Request seasonal property maintenance in Saskatoon"
      },
      {
        "href": "/blog/drafty-exterior-door-winter-repair-saskatoon",
        "label": "How to assess a drafty exterior door"
      },
      {
        "href": "/blog/winter-home-maintenance-checklist-saskatoon",
        "label": "Saskatoon winter home maintenance checklist"
      },
      {
        "href": "/ceiling-drywall-water-damage-repair-saskatoon",
        "label": "Drywall repair after a water problem has been resolved"
      }
    ]
  },
  "drafty-exterior-door-winter-repair-saskatoon": {
    "title": "Drafty Exterior Door in Saskatoon? What to Check Before Replacing It",
    "pageTitle": "Drafty Exterior Door in Saskatoon? What to Check Before Replacing It | SaskHandy",
    "metaDescription": "Find out why cold air enters around your exterior door, when new weatherstripping or a door sweep helps, and when to hire a repair professional.",
    "badge": "Homeowner guide",
    "intro": "If cold air is coming in around an exterior door in your Saskatoon home, check the weatherstripping along the frame, the sweep at the bottom and the way the door closes before considering replacement. A worn seal on a door that still fits well may only need new weatherstripping. A door that rubs, sags or fails to latch needs its alignment or hardware assessed first. Water damage, a warped door or a seriously damaged frame can require a larger repair. Fixing the right part can make a chilly entrance more comfortable without replacing the entire door.",
    "readTime": "4 min read",
    "datePublished": "2026-12-30",
    "sections": [
      {
        "heading": "Find the source of the cold air",
        "paragraphs": [
          "On a cold or windy day, stand inside with the door fully closed. Move the back of your hand near the top, sides and bottom of the opening, and around the junction between the frame and interior trim. Look for daylight through unintended gaps and check the seals for missing pieces, cracks or flattened sections. You do not need a candle or other flame to look for a draft.",
          "Try closing the door gently on a strip of paper at an accessible part of the seal, keeping your fingers clear. Compare the resistance as you pull it out at several points. Where the paper slides out much more easily, the seal may not be making consistent contact. This simple check is not an airtightness measurement. A cold door surface, especially one with glass, can also create discomfort without air leaking through a gap."
        ]
      },
      {
        "heading": "Match the repair to the location of the draft",
        "paragraphs": [
          "Along the top or sides: check whether the compressible strip is damaged or simply failing to meet the door. A replacement should match the door design and fit without making the latch hard to engage.",
          "At the floor: inspect the flexible sweep attached to the bottom of the door and the fixed threshold it closes against. The sweep may be worn, or the threshold may need adjustment according to the manufacturer’s directions. Choose a durable compatible replacement rather than piling on extra foam.",
          "Near the trim: if the door seals well but air is coming from behind the frame or casing, the installation around the opening may need attention instead. A qualified repairer can assess the gaps, insulation and moisture protection. Do not indiscriminately fill exterior drainage openings with sealant."
        ]
      },
      {
        "heading": "Does the door stick, sag or need to be pushed shut?",
        "paragraphs": [
          "Open and shut it normally and observe where it catches. In Saskatchewan’s heating season, cold, moisture and changes in fit can make existing alignment issues more noticeable. Uneven gaps, a loose hinge or a latch that no longer lines up are reasons to assess the door and frame before fitting thicker weatherstripping. A poorly fitted seal can make the problem worse.",
          "If the frame is soft, split or visibly moving, or several doors suddenly stop fitting, arrange an assessment by an appropriately qualified professional rather than trimming the door to mask the symptom. Seek prompt repair if an exterior door no longer locks securely or an exit is difficult to open."
        ]
      },
      {
        "heading": "Keep exits and ventilation functional",
        "paragraphs": [
          "SaskEnergy’s October 8, 2026 energy-saving guidance recommends replacing worn door and window seals to reduce unwanted heat loss. But an effective repair must not prevent the door from opening freely. The Saskatoon Fire Department advises keeping exit doors accessible and checking that they operate properly during winter.",
          "If the door leads into an attached garage, use suitable replacement seals and have a qualified door professional address any fault with its closing or latching equipment. Do not alter a fire-rated assembly or disable its self-closing mechanism. Leave intended ventilation and combustion-air openings unobstructed, and ask a licensed heating contractor about ventilation concerns rather than sealing them shut."
        ]
      },
      {
        "heading": "What to include in a Saskatoon door repair request",
        "paragraphs": [
          "Provide a photo of the whole door, close-ups of the worn seals and threshold, the type of door, where you feel cold air and whether it sticks or locks normally. For example: “Cold air comes in at the bottom of my back door and the sweep is torn. The door closes and locks without extra force. Please check the threshold and quote a compatible replacement.”",
          "Ask for a clear scope covering diagnosis, adjustment if needed, old seal removal, materials and a check of normal closing and locking after the work. For routine door adjustments or weatherstripping, SaskHandy lets you post a job, compare available quotes and independent local professional profiles, and pay through the platform. Confirm the provider’s experience and availability before booking."
        ]
      },
      {
        "heading": "Sources (checked December 30, 2026)",
        "paragraphs": [
          "Government of Canada, Keeping the Heat In, sections 2.1 and 8.2 (page dated November 5, 2026): https://www.canada.ca/en/environment-climate-change/services/energy-efficiency/home-energy-efficiency/keeping-heat.html",
          "SaskEnergy, Five tips for keeping the heat in and your costs down (October 8, 2026): https://www.saskenergy.com/about-us/stories/five-tips-keeping-heat-and-your-costs-down",
          "Saskatchewan Home Warranty, Care and Maintenance Guide, chapter 6 (2019 edition): https://saskhw.com/wp-content/uploads/2023/05/SKNHWP-Care-and-Maintenance-Guide_V2019.07pdf.pdf",
          "City of Saskatoon, Fire and carbon monoxide safety during the winter season (December 9, 2024): https://www.saskatoon.ca/news-releases/fire-and-carbon-monoxide-safety-during-winter-season",
          "Save on Energy, Air leaks: What you need to know (paper test): https://www.saveonenergy.ca/For-Your-Home/Advice-and-Tips/Air-Leaks"
        ]
      }
    ],
    "relatedLinks": [
      {
        "href": "/property-maintenance-saskatoon",
        "label": "Request seasonal property maintenance in Saskatoon"
      },
      {
        "href": "/deadbolt-and-door-lock-replacement-saskatoon",
        "label": "Door lock and deadbolt replacement help"
      },
      {
        "href": "/blog/winter-home-maintenance-checklist-saskatoon",
        "label": "Saskatoon winter home maintenance checklist"
      },
      {
        "href": "/blog/what-homeowners-should-ask-before-accepting-a-bid",
        "label": "Questions to ask before accepting a repair quote"
      }
    ]
  },
  "bathtub-shower-recaulking-quote-guide-saskatoon": {
    "title": "Bathtub and Shower Recaulking in Saskatoon: Cost and Repair Guide",
    "pageTitle": "Bathtub and Shower Recaulking in Saskatoon: Cost and Repair Guide | SaskHandy",
    "metaDescription": "Know when to replace bathroom caulk, what affects the cost of a Saskatoon recaulking job, when to call a plumber and how to compare quotes.",
    "badge": "Homeowner guide",
    "intro": "Bathtub or shower caulking should be replaced when it splits, pulls away from the surface or leaves open seams where water can enter. For a Saskatoon home with sound tile and no underlying leak, a recaulking job generally involves stripping the failed sealant, preparing the joint and applying a compatible bathroom sealant. The cost depends on the condition and length of the seams, removal time, materials and the provider’s minimum visit charge. If water is escaping from a pipe, drain or damaged shower base, fresh caulk alone will not solve it.",
    "readTime": "4 min read",
    "datePublished": "2026-12-28",
    "sections": [
      {
        "heading": "Do you need new caulk or a different repair?",
        "paragraphs": [
          "Start with a visual check of the dry bathroom. Look for a bead lifting from the tub edge, a split where the shower wall meets the base, or spots of persistent discolouration in the sealant. A flexible sealant is used at joints that need to accommodate movement; the rigid grout between tiles serves a different purpose. Tell the repair provider if either is damaged, rather than assuming all the gaps should be filled with silicone.",
          "Swollen trim, a soft wall, loose tile, a damp ceiling below the bathroom or a musty smell that returns after cleaning can indicate a more serious moisture problem. Avoid using the affected fixture if you suspect a leak. Have a qualified professional find and repair the source before closing up damaged surfaces. If mould returns repeatedly or covers a large area, seek a qualified moisture or mould remediation professional, as recommended by Health Canada."
        ]
      },
      {
        "heading": "What affects the cost of recaulking in Saskatoon?",
        "paragraphs": [
          "A straightforward tub-to-wall joint is a different job from a tiled shower with several vertical corners, an enclosure track and a deteriorated base seal. The number of seams, whether the old silicone is difficult to remove, access to corners, and time required to clean and dry the surfaces all affect the work. A provider may quote a fixed job price or charge for time and materials; ask whether travel, disposal, supplies and applicable taxes are included.",
          "Publicly advertised prices vary by scope, and we could not establish a dependable Saskatoon average specifically for full bathtub or shower recaulking. Request itemized local quotes in Canadian dollars for the same seams instead of budgeting from a generic hourly rate. Keep any investigation or repair of suspected water damage separate from the basic resealing estimate."
        ]
      },
      {
        "heading": "What a proper resealing job includes",
        "paragraphs": [
          "Ask for complete removal of the failed bead, cleaning and drying of the exposed joint, an inspection of the accessible surfaces, and application of a bathroom sealant compatible with those materials. Applying a new bead over loose or contaminated caulk is unlikely to produce a reliable seal. The installer should follow the tub or shower manufacturer’s instructions, including which seams to seal. Some enclosure designs intentionally leave drainage paths open.",
          "Before scheduling, ask how long the affected shower or tub must stay unused. Water-exposure times vary by sealant and fixture. For example, DAP’s Canadian technical sheet for its 100% Silicone Rubber Kitchen, Bath & Plumbing product specifies 12 hours before water exposure and 24 hours for full cure. Other products have different requirements. Follow the instructions for the actual materials used and the enclosure manual rather than a universal waiting time."
        ]
      },
      {
        "heading": "When is a licensed plumber needed?",
        "paragraphs": [
          "Routine replacement of an accessible surface bead is not the same as altering plumbing. If a supply line, drain, valve or concealed connection may be leaking, arrange an assessment by a licensed plumbing contractor registered with the City of Saskatoon. The City’s homeowner plumbing guide explains which work requires a permit and which basic repairs or like-for-like replacements are exempt. Ask the contractor to confirm the applicable requirements if the repair extends beyond caulking."
        ]
      },
      {
        "heading": "How to prepare a clear quote request",
        "paragraphs": [
          "Include your Saskatoon neighbourhood, a wide photo of the tub or shower, close-ups of each damaged seam, the approximate length of the bead, and whether you have noticed moisture outside the enclosure. Provide the model of the enclosure if known. Ask whether the quote covers old sealant removal, preparation, materials, cleanup and instructions for returning the bathroom to use.",
          "During Saskatoon’s heating season, a steamy bathroom still needs a way to release moisture even when it is too cold to leave windows open. Health Canada advises using a bathroom exhaust fan during bathing and for at least half an hour afterwards, ensuring it vents outdoors. Wipe down wet surfaces and deal promptly with any failed grout, sealant or leaks.",
          "For routine recaulking, you can post a job on SaskHandy, compare available written quotes and local professional profiles, and pay through the platform once you have selected a suitable independent provider. Confirm the provider’s availability and scope beforehand."
        ]
      },
      {
        "heading": "Sources (checked December 28, 2026)",
        "paragraphs": [
          "Health Canada, Guide to addressing moisture and mould indoors (January 2023): https://www.canada.ca/en/health-canada/services/publications/healthy-living/addressing-moisture-mould-your-home.html",
          "City of Saskatoon, Homeowner Plumbing Permit: https://www.saskatoon.ca/services-residents/homebuilding-renovations-improvements/project-guides/homeowner-plumbing-permit",
          "City of Saskatoon, Plumbing permit requirements: https://www.saskatoon.ca/business-development/building-development-construction/plumbing",
          "DAP Canada, 100% Silicone Rubber Kitchen, Bath & Plumbing technical data sheet (July 2021): https://dap.ca/media/8931/072021_cda-100-silicone_kb_en_tds_final.pdf",
          "MAAX Bathware Canada, Shower door installation FAQ: https://maax.ca/services/faqs",
          "Home Depot Canada, Bathroom recaulking scope and cost factors: https://www.homedepot.ca/en/home/home-services/handiwork/caulking-services.html"
        ]
      }
    ],
    "relatedLinks": [
      {
        "href": "/caulking-repair-bathtub-shower-saskatoon",
        "label": "Request bathtub and shower caulking help in Saskatoon"
      },
      {
        "href": "/ceiling-drywall-water-damage-repair-saskatoon",
        "label": "Ceiling water damage repair after the leak is fixed"
      },
      {
        "href": "/blog/winter-window-condensation-saskatoon",
        "label": "Managing moisture and condensation in winter"
      },
      {
        "href": "/blog/what-homeowners-should-ask-before-accepting-a-bid",
        "label": "What to check before accepting a repair quote"
      }
    ]
  },
  "tv-mounting-holiday-safety-checklist-saskatoon": {
    "title": "New TV or Furniture? A Safe Holiday Setup Guide for Saskatoon",
    "pageTitle": "New TV or Furniture? A Safe Holiday Setup Guide for Saskatoon | SaskHandy",
    "metaDescription": "Setting up a new TV or furniture in Saskatoon? Check wall mounts, anti-tip anchors, cable safety and what to include in an installation quote.",
    "badge": "Homeowner guide",
    "intro": "If you have a new television, dresser or bookcase this Christmas, secure it before putting it into everyday use. Choose a TV bracket rated for your model and compatible with the wall, anchor furniture according to the manufacturer’s instructions, and keep electrical cords and exits clear. In Saskatoon, where holiday gatherings often mean rearranging living rooms and bringing out extra seating, it is worth checking the entire room before children or guests use it.",
    "readTime": "4 min read",
    "datePublished": "2026-12-25",
    "sections": [
      {
        "heading": "Is a wall mount or a TV stand safer?",
        "paragraphs": [
          "Health Canada recommends securing a flat-screen television to the wall where feasible. A TV on a stand also needs protection against tipping: choose a stable stand designed for the screen’s dimensions and weight, and use the manufacturer’s recommended restraints to secure both the television and the furniture as appropriate. Don’t place a television on an ordinary dresser just because it fits.",
          "Before buying a bracket, find the TV model number and check its weight and the mounting-hole pattern (often called VESA). A fixed bracket suits a room where the seating faces the screen; an articulating bracket lets you adjust the viewing angle but needs suitable structural support. Check both the TV and bracket instructions, including wall requirements. If you are unsure whether your wall has wood framing, metal studs, masonry or hidden utilities, ask a qualified installer to assess it before drilling."
        ]
      },
      {
        "heading": "Keep furniture from becoming a climbing hazard",
        "paragraphs": [
          "Even a dresser that feels solid can become unstable when several drawers are pulled out or a child climbs it. Use the correct anti-tip hardware for the piece and wall, and finish the anchoring step before putting the furniture into service. Store heavier belongings near the bottom and avoid placing toys or other tempting objects up high.",
          "For second-hand or new furniture, look up the model in the federal recalls and safety alerts database. If the instructions or hardware are missing, contact the manufacturer for guidance rather than improvising with leftover screws. Keep children away from unfinished installations and supervise them even after the furniture has been secured."
        ]
      },
      {
        "heading": "Plan safe cable routes and clear space around heaters",
        "paragraphs": [
          "In its December 7, 2026 holiday safety notice, the Saskatoon Fire Department reminded residents to prevent cord-related hazards, avoid overloaded outlets and maintain a one-metre clearance between heaters and combustible items. When choosing a spot for your new screen or media cabinet, leave doorways and walking paths unobstructed and follow the equipment’s ventilation and heat-clearance instructions.",
          "An appropriate surface-mounted cable cover may be a practical way to tidy cables without opening the wall. Do not hide ordinary power cords inside walls or under rugs. If the new layout requires an outlet to be added or moved, use a licensed Saskatchewan electrical contractor and ask about the required permit. The provincial Technical Safety Authority of Saskatchewan (TSASK) provides guidance on electrical permits."
        ]
      },
      {
        "heading": "What should a Saskatoon installation quote include?",
        "paragraphs": [
          "Before requesting a quote, take a photo of the planned wall and gather the TV model, screen size, bracket model and furniture assembly instructions. Tell the installer if the wall is above a fireplace, the screen needs to be carried upstairs, or a second person may be needed for safe lifting. If you rent, confirm permission before permanent alterations.",
          "Ask whether the price includes the bracket or anchors, installation, levelling, cable tidying and removal of old mounting hardware. Check whether the provider has experience with your wall type and whether any electrical work requires a separate licensed contractor. Compare the written scope and clarify what will happen if the wall is not suitable."
        ]
      },
      {
        "heading": "Get help with the setup, not just the assembly",
        "paragraphs": [
          "If you need help with TV mounting, furniture assembly or furniture anchoring in Saskatoon, post the specific job on SaskHandy. It is a local marketplace where you can compare available quotes, review independent professional profiles and pay through the platform. Confirm availability and suitability before arranging the visit. The related service pages and quote checklist below can help you prepare."
        ]
      },
      {
        "heading": "Sources (checked December 25, 2026)",
        "paragraphs": [
          "City of Saskatoon, Holiday Fire Safety (December 7, 2026): https://www.saskatoon.ca/news-releases/holiday-fire-safety-1",
          "Health Canada, Furniture, appliance and television tip-overs (January 24, 2025): https://www.canada.ca/en/health-canada/services/household-products/furniture-appliance-television-tip-overs.html",
          "Government of Canada, Recalls and safety alerts database: https://recalls-rappels.canada.ca/en",
          "Technical Safety Authority of Saskatchewan, Home/Farm Owner Electrical Wiring Permit: https://www.tsask.ca/permit-inspection/home-farm-owner-electrical-wiring-permit/",
          "Home Depot Canada, TV wall mount selection and planning: https://www.homedepot.ca/en/home/ideas-how-to/decor/how-to-mount-tv-on-the-wall-and-hide-cables.html",
          "Health Canada, Electrical product safety: https://www.canada.ca/en/health-canada/services/home-safety/electrical-products.html"
        ]
      }
    ],
    "relatedLinks": [
      {
        "href": "/tv-mounting-saskatoon",
        "label": "TV mounting in Saskatoon"
      },
      {
        "href": "/furniture-assembly-saskatoon",
        "label": "Furniture assembly in Saskatoon"
      },
      {
        "href": "/blog/furniture-assembly-quote-checklist-saskatoon",
        "label": "Furniture assembly quote checklist"
      },
      {
        "href": "/blog/what-homeowners-should-ask-before-accepting-a-bid",
        "label": "Questions to ask before accepting a quote"
      }
    ]
  },
  "saskatoon-after-snowstorm-home-clearing-checklist": {
    "title": "After a Saskatoon Snowstorm: What to Clear Beyond Your Driveway",
    "pageTitle": "After a Saskatoon Snowstorm: What to Clear Beyond Your Driveway | SaskHandy",
    "metaDescription": "Saskatoon homeowners can use this post-snowstorm checklist for sidewalks, steps, exits, snowbanks and safe access to gas equipment.",
    "badge": "Homeowner guide",
    "intro": "On December 22, 2026, the City of Saskatoon reported approximately 21 centimetres of snow since Monday morning, with drifting complicating the cleanup. A clear driveway is useful, but several less obvious parts of your property also need attention after a major snowfall. Here is a practical checklist for getting your home accessible again, including what to leave to the City or a qualified professional.",
    "readTime": "4 min read",
    "sections": [
      {
        "heading": "1. Clear the public sidewalk bordering your property",
        "paragraphs": [
          "Under Saskatoon’s Sidewalk Clearing Bylaw, residential properties must have adjacent City sidewalks free of snow and ice within 48 hours after snowfall. A corner lot may have sidewalks along both the front and side of the property. The requirement applies to the public sidewalk, not just the path to your front door.",
          "Work towards an even, wide route that someone using a wheelchair, walker or stroller can navigate. A narrow trench through a deep drift is not the same as an accessible sidewalk. Move the removed snow onto your property instead of pushing it into the street. If you cannot safely clear the sidewalk, arrange help promptly."
        ]
      },
      {
        "heading": "2. Check steps, ramps and secondary exits",
        "paragraphs": [
          "Walk around the accessible parts of your home and identify entrances that may have filled in again due to wind. Make sure the front steps, back door, accessible ramps and emergency exit routes have enough space to be used. Clear the landing and the area where a door swings so it can open properly.",
          "Look for hard-packed snow or ice in heavily travelled spots. Wear footwear with good grip, use appropriate traction material and avoid rushing to lift large loads. If the surface or exertion makes clearing unsafe, stop and arrange help. If a handrail is loose, keep people away from the unsafe area and have it repaired before relying on it for support."
        ]
      },
      {
        "heading": "3. Leave room around heating equipment and vents",
        "paragraphs": [
          "Snow can pile against the side of a house and conceal outdoor appliance vents. SaskEnergy advises keeping gas meters and exterior vents unobstructed, and leaving a clear path for utility personnel. Never pile cleared snow against gas equipment or use powered snow-clearing machinery near the meter.",
          "Loose snow on an accessible meter can be gently brushed away with a soft broom, following SaskEnergy’s guidance. Never chip at ice on the equipment, use hot water or attempt a gas repair. If ice cannot be safely removed, contact SaskEnergy at 1-888-700-0427. If you suspect a damaged vent or heating fault, consult a licensed heating contractor. If a carbon monoxide alarm sounds, leave the building, call 911 from outside and wait for responders to confirm it is safe to return."
        ]
      },
      {
        "heading": "4. Plan for the snow left by street grading",
        "paragraphs": [
          "The City’s December 22 update noted that additional drifting can mean previously cleared roads need more attention. A snow ridge may also appear during grading. If a City plow has left a large ridge across the public sidewalk or a residential street is blocked by drifting, contact the Service Saskatoon Customer Care Centre at 306-975-2476 for guidance. Check the City’s Snow and Ice Report for road clearing progress.",
          "For snow on your own property, identify a storage spot away from entrances, sightlines, meters and vents. Recheck the approach to your garage or walkway after grading and whenever the wind shifts. Avoid climbing onto an icy roof or ladder to remove snow; roof snow loads and ice dams should be assessed by an experienced contractor using appropriate safety equipment."
        ]
      },
      {
        "heading": "5. Ask for the help you actually need",
        "paragraphs": [
          "If the work is too much to do yourself, write down the areas needing attention: the public sidewalk, front and rear paths, steps and driveway entrance. Note snow depth, packed ice, steep surfaces and where the snow can be stored. Mention any restricted areas or access requirements, and agree on whether a second visit or de-icing is included. Share photos taken from a safe location.",
          "Post a snow clearing or minor maintenance job on SaskHandy to request quotes from independent local professionals in Saskatoon. Confirm a provider’s availability and suitability before relying on a visit. If a neighbour can lend a hand in the meantime, that can also make walking routes safer for everyone."
        ]
      },
      {
        "heading": "Sources (checked December 23, 2026)",
        "paragraphs": [
          "City of Saskatoon, December 22, 2026 snowfall progress update: https://www.saskatoon.ca/news-releases/city-crews-make-progress-clearing-priority-streets-following-significant-snowfall",
          "City of Saskatoon, Sidewalk Clearing: https://www.saskatoon.ca/moving-around/driving-roadways/winter-road-maintenance/sidewalk-clearing",
          "City of Saskatoon, Winter Walking & Snow Clearing: https://www.saskatoon.ca/moving-around/walking/winter-walking-snow-clearing",
          "City of Saskatoon, Snow & Ice Report: https://www.saskatoon.ca/moving-around/driving-roadways/winter-road-maintenance/snow-and-ice-report",
          "SaskEnergy, Snow and Ice: https://www.saskenergy.com/staying-safe/severe-weather/snow-and-ice",
          "SaskEnergy, Carbon Monoxide: https://www.saskenergy.com/staying-safe/carbon-monoxide",
          "Saskatoon Fire Department, Fire and carbon monoxide safety during the winter season, December 9, 2024: https://www.saskatoon.ca/news-releases/fire-and-carbon-monoxide-safety-during-winter-season",
          "City of Saskatoon, Sidewalk Clearing Bylaw No. 8463: https://www.saskatoon.ca/bylaw/8463",
          "City of Saskatoon, Sidewalk Clearing brochure (snow windrows and corner lots): https://www.saskatoon.ca/sites/default/files/Snow%20Clearing%20brochure_WEB.pdf",
          "Government of Canada, Winter weather safety tips: https://www.canada.ca/en/department-national-defence/maple-leaf/defence/2023/12/winter-weather-safety-tips.html"
        ]
      }
    ],
    "relatedLinks": [
      {
        "href": "/snow-removal-saskatoon",
        "label": "Request snow clearing help in Saskatoon"
      },
      {
        "href": "/blog/snow-removal-quote-checklist-saskatoon",
        "label": "Snow removal quote checklist"
      },
      {
        "href": "/property-maintenance-saskatoon",
        "label": "Local property maintenance"
      },
      {
        "href": "/blog/winter-home-maintenance-checklist-saskatoon",
        "label": "Winter home maintenance guide"
      }
    ]
  },
  "saskatoon-holiday-cleanup-2026-2027": {
    "title": "Saskatoon Holiday Cleanup: 2026–27 Collection Dates and Home Checklist",
    "pageTitle": "Saskatoon Holiday Cleanup: 2026–27 Collection Dates and Home Checklist | SaskHandy",
    "metaDescription": "Check Saskatoon’s holiday waste collection dates, tree drop-off and bulky item options, then plan a practical post-holiday cleanup at home.",
    "badge": "Homeowner guide",
    "intro": "A busy Christmas can leave the house full of cardboard boxes, decorations and furniture you no longer need. Saskatoon’s City holiday service notice, issued December 15, 2026, also means some waste collection dates will be different this year. Here is how to plan the cleanup before the holidays begin and tackle it without blocking your walkways or making unnecessary trips.",
    "readTime": "4 min read",
    "sections": [
      {
        "heading": "Mark the two revised waste collection dates",
        "paragraphs": [
          "If your garbage, recycling or organics cart would normally be collected on Friday, December 25, 2026, put it out for Saturday, December 26 instead. Collections scheduled for Friday, January 1, 2027 move to Saturday, January 2. The City says other collection days will stay the same. Check the address-specific Collection Calendar rather than assuming all households are affected.",
          "The Material Recovery Centre and landfill will be shut on both Christmas Day and New Year’s Day. Plan any disposal trip around those closures and confirm operating hours before loading the vehicle."
        ]
      },
      {
        "heading": "Sort the packaging before the blue cart fills up",
        "paragraphs": [
          "Break down clean, dry shipping boxes and remove the packaging inside. If large cardboard pieces will not fit, a City recycling depot may be an option. Separate foam packaging: the City’s cardboard recycling guide says Styrofoam is not accepted in its blue carts or recycling depots, but can go to SARCAN. Keep reusable gift bags, boxes and ribbons for next year.",
          "Choose a dry spot on your property for items that must wait for the next collection. Keep stairs, exits and furnace or heating equipment clear. On collection day, close the cart lid completely and put the cart on a level, accessible surface, not on a pile of snow. The City’s general set-out time is by 7 a.m. Clear snow that blocks the cart’s collection area and follow the placement guidance for your street or back lane. Arrange help if heavy snow or ice makes reaching your carts unsafe."
        ]
      },
      {
        "heading": "Plan Christmas tree disposal in advance",
        "paragraphs": [
          "Natural Christmas trees can be dropped off at no charge at the Material Recovery Centre’s Sort & Go, 42 Valley Road, from December 26, 2026 through January 31, 2027, between 8 a.m. and 4:45 p.m., except January 1 when it is closed. Remove the stand, ornaments, tinsel, bags and ties before taking the tree.",
          "The City also offers a paid tree pickup option through its Large Waste Pickup Pilot. Booking capacity is limited; check the current schedule before relying on it. Do not leave an unbooked tree beside your cart or in the back lane. Artificial trees are not accepted for tree composting; consider reusing or donating one in good condition."
        ]
      },
      {
        "heading": "What to do with bulky furniture",
        "paragraphs": [
          "If a new gift replaces an old table, shelving unit or chair, first decide whether the older piece can be safely repaired, given away or sold. For items that really need disposal, the City’s Large Waste Pickup Pilot has paused general collections for the holidays. As of December 21, 2026, its booking page says January collections will initially be for Christmas trees only, with bookings for other bulky items expected to return near the end of January. Check for updates; this is not a guaranteed date.",
          "Once you know the disposal or donation destination, plan safe moving help. Measure the item and doorways, identify tight turns and stairs, and keep icy paths clear. The City’s pilot requires residents to arrange moving items out of the home themselves before collection; do not lift heavy furniture alone and use qualified help for appliance disconnection and handling when needed."
        ]
      },
      {
        "heading": "Make a home reset checklist",
        "paragraphs": [
          "When the decorations are down, check entryway floors, loose cabinet handles, marks on walls, and furniture that needs assembling or adjusting. Separate cleaning from repair tasks so each provider understands what is included. Retain the hardware and assembly instructions for new furniture, and follow its anchoring requirements.",
          "For the jobs you cannot get to, describe the rooms, number of items, stairs, photos and your desired completion date on SaskHandy. You can request quotes from independent local professionals for cleaning, assembly or minor property maintenance in Saskatoon. Confirm availability and scope before booking, including whether cleanup or disposal is part of the quote."
        ]
      },
      {
        "heading": "City of Saskatoon sources (checked December 21, 2026)",
        "paragraphs": [
          "Holiday Hours and Adjusted Civic Services, December 15, 2026: https://www.saskatoon.ca/news-releases/holiday-hours-and-adjusted-civic-services-christmas-day-boxing-day-and-new-years-day-1",
          "Collection Calendar: https://www.saskatoon.ca/services-residents/waste-recycling/collection-calendar",
          "Cardboard Recycling: https://www.saskatoon.ca/services-residents/waste-recycling/recycling/cardboard-recycling",
          "Cart Care: https://www.saskatoon.ca/services-residents/waste-recycling/cart-care",
          "Christmas Tree Composting: https://www.saskatoon.ca/services-residents/waste-recycling/organics-food-yard-waste/christmas-tree-composting",
          "Large Waste Pickup Pilot and booking update: https://www.saskatoon.ca/services-residents/waste-recycling/garbage/large-waste-pickup-pilot"
        ]
      }
    ],
    "relatedLinks": [
      {
        "href": "/house-cleaning-saskatoon",
        "label": "House cleaning help in Saskatoon"
      },
      {
        "href": "/property-maintenance-saskatoon",
        "label": "Property maintenance in Saskatoon"
      },
      {
        "href": "/furniture-assembly-saskatoon",
        "label": "Furniture assembly help"
      },
      {
        "href": "/snow-removal-saskatoon",
        "label": "Snow removal for safe access"
      }
    ]
  },
  "winter-window-condensation-saskatoon": {
    "title": "Winter Window Condensation in Saskatoon: What to Check and Fix",
    "pageTitle": "Winter Window Condensation in Saskatoon: What to Check and Fix | SaskHandy",
    "metaDescription": "Foggy or frosted windows in winter? Learn how Saskatoon homeowners can identify moisture problems, protect window sills and plan the right repair.",
    "badge": "Homeowner guide",
    "intro": "Waking up to water droplets or frost on your windows is a familiar winter problem in Saskatoon. It does not automatically mean you need new windows. Where the moisture appears, how often it returns and what is happening elsewhere in the house can help you decide what to fix first.",
    "readTime": "4 min read",
    "sections": [
      {
        "heading": "1. Locate the moisture before choosing a repair",
        "paragraphs": [
          "When warm, damp indoor air meets cold glass, water can collect on the surface. Start by wiping the room-facing glass with a clean cloth. If the fog clears, it is surface condensation. When it returns during cooking, showers or especially cold mornings, record the room and timing.",
          "If the fog remains trapped inside a sealed double-glazed or triple-glazed unit, the glass seal may have failed. A window specialist can determine whether replacing the glass unit is enough. Check the warranty before ordering work.",
          "Water stains above a window, damp drywall after snow melts or a soft sill may point to a leak rather than ordinary condensation. Arrange an assessment instead of sealing or painting over the problem."
        ]
      },
      {
        "heading": "2. Make three changes indoors",
        "paragraphs": [
          "First, let warm air circulate near the window. Move furniture away from heating registers and open curtains or blinds during the day. Check that bedding and other items do not trap moisture against an exterior wall. Keep coverings safely clear of heaters.",
          "Second, cut down on moisture where it is produced. Use a bathroom exhaust fan while bathing and afterwards, and use a range hood that exhausts outdoors when cooking. Avoid drying loads of wet laundry in a room that already has damp windows. If you have a heat recovery ventilator, use it as directed by its manufacturer.",
          "Third, use a humidity meter to track indoor conditions. Health Canada generally recommends 30–50% relative humidity. In severe Saskatchewan cold, window condensation can still develop within that range. Watch the glass as outdoor temperatures fall and reduce excess moisture where appropriate. Dry pooled water on the sill promptly with a cloth."
        ]
      },
      {
        "heading": "3. Decide whether maintenance or a specialist is needed",
        "paragraphs": [
          "Inspect accessible window trim and movable sashes for cracked seals, gaps and loose hardware. A suitable repair may involve replacing worn weatherstripping or renewing deteriorated interior sealant once the cause of moisture is understood. Do not seal drainage holes, ventilation openings or windows needed for emergency escape.",
          "Leave hard-to-reach exterior work, suspected hidden leaks, decayed framing and failed glazing to experienced window or building-envelope contractors. If ventilation is ineffective, consult a qualified HVAC contractor; use appropriately licensed trades for regulated electrical or mechanical work. Persistent or extensive mould also needs professional assessment, rather than being covered with another layer of paint."
        ]
      },
      {
        "heading": "4. Put together a useful repair request",
        "paragraphs": [
          "Before asking for quotes, take a photo of each affected window and a close-up of the sill or trim. Write down the number of windows, rooms affected, visible damage, whether droplets can be wiped away and any steps you have already tried.",
          "For example: “Two bedroom windows collect moisture along the bottom edge on cold mornings. The glass clears when wiped, but the painted trim is starting to peel. Please assess the trim and weatherstripping and quote suitable minor repairs once the moisture cause is addressed.”",
          "If you have identified a straightforward maintenance job, post it on SaskHandy to request help from independent local professionals in Saskatoon. Compare what each quote includes, and confirm the provider’s experience. Diagnose the moisture problem before spending money on drywall, trim or paint restoration."
        ]
      },
      {
        "heading": "Sources and further reading",
        "paragraphs": [
          "Natural Resources Canada, Condensation (accessed December 18, 2026): https://natural-resources.canada.ca/energy-efficiency/product-energy-ratings/condensation",
          "Government of Canada, Keeping the Heat In, Part 8 — Upgrading windows and exterior doors (accessed December 18, 2026): https://www.canada.ca/en/environment-climate-change/services/energy-efficiency/home-energy-efficiency/keeping-heat.html",
          "Health Canada, Guide to addressing moisture and mould indoors (accessed December 18, 2026): https://www.canada.ca/en/health-canada/services/publications/healthy-living/addressing-moisture-mould-your-home.html"
        ]
      }
    ],
    "relatedLinks": [
      {
        "href": "/property-maintenance-saskatoon",
        "label": "Property maintenance in Saskatoon"
      },
      {
        "href": "/baseboard-and-trim-installation-saskatoon",
        "label": "Trim installation and repair"
      },
      {
        "href": "/drywall-repair-and-patching-saskatoon",
        "label": "Drywall repair after moisture is resolved"
      },
      {
        "href": "/blog/winter-home-maintenance-checklist-saskatoon",
        "label": "Winter home maintenance checklist"
      }
    ]
  },
  "furniture-assembly-quote-checklist-saskatoon": {
  "title": "Furniture Assembly Quotes in Saskatoon: What to Compare",
  "pageTitle": "Furniture Assembly Quotes in Saskatoon: What to Compare | SaskHandy",
  "metaDescription": "A good assembly quote describes the furniture, location, scope and any additional setup. Use this checklist when requesting local help.",
  "badge": "Homeowner guide",
  "intro": "A good assembly quote describes the furniture, location, scope and any additional setup. Use this checklist when requesting local help.",
  "readTime": "3 min read",
  "sections": [
    {
      "heading": "Identify every item",
      "paragraphs": [
        "List the brand, model, number of boxes and assembled dimensions. Include an instruction link if available. Say whether items are delivered to the room or need moving upstairs. If parts are missing, contact the retailer before booking assembly."
      ]
    },
    {
      "heading": "Agree on the work",
      "paragraphs": [
        "Ask whether the quote includes unpacking, assembly, moving pieces into position, packaging cleanup and manufacturer-required wall anchoring. Furniture that requires anchoring may need suitable wall hardware and permission from your landlord. Large pieces may require two people."
      ]
    },
    {
      "heading": "Compare pricing and timing",
      "paragraphs": [
        "A dresser, a wardrobe and a desk may take different amounts of time. Ask whether the provider charges for each item, an hourly rate or a fixed scope and whether travel or extra materials are included. Compare written quotes rather than relying on an unverified local price average."
      ]
    }
  ],
  "relatedLinks": [
    {
      "href": "/furniture-assembly-saskatoon",
      "label": "Request furniture assembly help"
    },
    {
      "href": "/ikea-furniture-assembly-saskatoon",
      "label": "IKEA furniture assembly"
    },
    {
      "href": "/wayfair-furniture-assembler-saskatoon",
      "label": "Wayfair furniture assembly"
    }
  ]
},
  "how-to-price-handyman-jobs": {
  "title": "How to Price Handyman Jobs: A Practical Quote Checklist",
  "pageTitle": "How to Price Handyman Jobs: A Practical Quote Checklist | SaskHandy",
  "metaDescription": "A sustainable handyman quote accounts for labour, materials, travel, overhead and the time you spend preparing and finishing the work. Start with a clear scope instead of guessing a price.",
  "badge": "Professional guide",
  "intro": "A sustainable handyman quote accounts for labour, materials, travel, overhead and the time you spend preparing and finishing the work. Start with a clear scope instead of guessing a price.",
  "readTime": "3 min read",
  "sections": [
    {
      "heading": "Calculate your actual costs",
      "paragraphs": [
        "Estimate hands-on labour, travel, shopping, setup and cleanup time. Include consumables, materials, disposal, equipment wear and business overhead. Your hourly or project rate needs to cover costs and leave room for profit. These are calculation inputs, not Saskatoon market-rate estimates."
      ]
    },
    {
      "heading": "Separate assumptions from commitments",
      "paragraphs": [
        "Explain which materials you supply, what the customer provides, exclusions, access requirements and whether hidden conditions require a revised quote. Use a written quote and obtain approval before adding work. Avoid quoting outside your qualifications."
      ]
    },
    {
      "heading": "Make the total understandable",
      "paragraphs": [
        "Show labour and materials separately when helpful, applicable taxes, fees, total price, validity period and payment terms. Review actual platform and processing fees before sending. Keep records of actual hours and costs to improve future estimates. Quick Quotes can help organize the scope and customer approval."
      ]
    }
  ],
  "relatedLinks": [
    {
      "href": "/handyman-quote-builder",
      "label": "Quick Quotes"
    },
    {
      "href": "/handyman-jobs-saskatoon",
      "label": "Local handyman work"
    }
  ]
},
  "winter-home-maintenance-checklist-saskatoon": {
  "title": "Winter Home Maintenance Checklist for Saskatoon",
  "pageTitle": "Winter Home Maintenance Checklist for Saskatoon | SaskHandy",
  "metaDescription": "Cold weather can make small maintenance issues more disruptive. Prioritize safe access, draft reduction and repairs that affect everyday use of your home.",
  "badge": "Homeowner guide",
  "intro": "Cold weather can make small maintenance issues more disruptive. Prioritize safe access, draft reduction and repairs that affect everyday use of your home.",
  "readTime": "3 min read",
  "sections": [
    {
      "heading": "Keep entrances accessible",
      "paragraphs": [
        "Check exterior lighting, handrails, steps, gates and weatherstripping. Clear snow and ice where it is safe to do so or request help. For sidewalk obligations, check current municipal guidance. Avoid unsafe roof or ladder work in icy conditions."
      ]
    },
    {
      "heading": "Check for signs of a problem",
      "paragraphs": [
        "Look for visible moisture, damaged seals, drafts, recurring condensation and doors that do not close properly. For water leaks, electrical faults, gas issues or suspected frozen plumbing, seek appropriate qualified help rather than guessing at a repair."
      ]
    },
    {
      "heading": "Bundle routine tasks",
      "paragraphs": [
        "Make a list of minor repairs, furniture assembly, door adjustments and paint touch-ups, then group related work into a clear request. Share photos and completion timing, confirm scope and ask about availability before relying on a visit."
      ]
    }
  ],
  "relatedLinks": [
    {
      "href": "/snow-removal-saskatoon",
      "label": "Snow removal"
    },
    {
      "href": "/property-maintenance-saskatoon",
      "label": "Property maintenance"
    },
    {
      "href": "/saskatoon-handyman-services",
      "label": "Home repairs"
    }
  ]
},
  "how-to-create-a-handyman-quote": {
  "title": "How to Create a Professional Handyman Quote",
  "pageTitle": "How to Create a Professional Handyman Quote | SaskHandy",
  "metaDescription": "A written quote helps the customer understand exactly what they are agreeing to and helps you avoid disputes over extras. Here is a practical structure for independent professionals.",
  "badge": "Professional guide",
  "intro": "A written quote helps the customer understand exactly what they are agreeing to and helps you avoid disputes over extras. Here is a practical structure for independent professionals.",
  "readTime": "3 min read",
  "sections": [
    {
      "heading": "Start with the scope",
      "paragraphs": [
        "Describe the requested task, location, quantities and expected result. Include materials and hardware, access, cleanup, exclusions and any work that requires separate approval. Avoid including personal customer information in public portfolio examples."
      ]
    },
    {
      "heading": "Show costs and conditions",
      "paragraphs": [
        "Include line items, labour, material costs, applicable taxes, total, expiry and payment terms. Clarify whether the quote assumes the existing wall, fixture or surface is suitable and how unexpected conditions will be handled."
      ]
    },
    {
      "heading": "Get approval before scheduling",
      "paragraphs": [
        "Share the quote securely with the customer, answer questions and obtain approval. Confirm availability, materials and payment status before starting. If the job changes, record a separate approved variation rather than silently modifying the original scope. SaskHandy Quick Quotes supports written estimates for your own customers."
      ]
    }
  ],
  "relatedLinks": [
    {
      "href": "/handyman-quote-builder",
      "label": "Create quotes on SaskHandy"
    },
    {
      "href": "/blog/how-to-price-handyman-jobs",
      "label": "How to price jobs"
    }
  ]
},

  "snow-removal-quote-checklist-saskatoon": {
  "title": "Snow Removal in Saskatoon: What to Include in a Quote Request",
  "pageTitle": "Snow Removal in Saskatoon: What to Include in a Quote Request | SaskHandy",
  "metaDescription": "A clear request helps local snow removal providers understand the work before they quote. Compare scope and timing instead of assuming a flat rate.",
  "badge": "Homeowner guide",
  "intro": "A clear request helps local snow removal providers understand the work before they quote. Compare scope and timing instead of assuming a flat rate.",
  "readTime": "3 min read",
  "sections": [
    {
      "heading": "Describe the areas that need clearing",
      "paragraphs": [
        "List the driveway, sidewalk, steps and entrances. Include approximate dimensions, snow depth, ice, parking access and where snow can be placed. Share a photo if possible without showing private details."
      ]
    },
    {
      "heading": "Compare one-time and recurring work",
      "paragraphs": [
        "Ask whether clearing after each snowfall or one visit is included. Agree on the snowfall threshold, timing, de-icing, equipment and any additional charges. Request availability before relying on a visit."
      ]
    },
    {
      "heading": "Compare the full quote",
      "paragraphs": [
        "Prices depend on the area, snow depth, ice, equipment and scope. SaskHandy does not yet have enough verified local transaction data to publish a reliable average. Ask available professionals for comparable quotes and confirm the scope before hiring."
      ]
    }
  ],
  "relatedLinks": [
    {
      "href": "/snow-removal-saskatoon",
      "label": "Request snow removal quotes"
    },
    {
      "href": "/property-maintenance-saskatoon",
      "label": "Property maintenance"
    }
  ]
},
  "finding-handyman-customers-saskatoon": {
  "title": "How to Find Handyman Customers in Saskatoon",
  "pageTitle": "How to Find Handyman Customers in Saskatoon | SaskHandy",
  "metaDescription": "Start with the services you can deliver reliably, build trust and make it easy for customers to understand your quotes. A marketplace can complement your own outreach.",
  "badge": "Professional guide",
  "intro": "Start with the services you can deliver reliably, build trust and make it easy for customers to understand your quotes. A marketplace can complement your own outreach.",
  "readTime": "3 min read",
  "sections": [
    {
      "heading": "Choose the work you can do well",
      "paragraphs": [
        "List specific services, your service area, tools, qualifications and availability. Avoid regulated work unless properly qualified. Ask past customers for honest reviews with permission."
      ]
    },
    {
      "heading": "Make it easy for customers to request a quote",
      "paragraphs": [
        "Share a profile and examples of your own completed work with consent. Explain the scope, materials, labour, taxes where applicable, exclusions and timing in a written quote. Do not promise dates you cannot meet."
      ]
    },
    {
      "heading": "Use local channels and keep your commitments",
      "paragraphs": [
        "Respond to genuine requests in community groups where allowed, ask satisfied customers for referrals, and approach property managers with a clear service list. On SaskHandy, complete ID Name Matched approval before bidding and use Quick Quotes for your existing customers. Job availability varies. Review applicable fees before accepting."
      ]
    }
  ],
  "relatedLinks": [
    {
      "href": "/handyman-jobs-saskatoon",
      "label": "Join as a professional"
    },
    {
      "href": "/handyman-quote-builder",
      "label": "Quick Quotes"
    }
  ]
},

  "how-to-hire-a-handyman-in-saskatchewan": {
    title: "How to Hire a Handyman in Saskatchewan",
    pageTitle: "How to Hire a Handyman in Saskatchewan | SaskHandy",
    metaDescription:
      "Learn how to hire a handyman in Saskatchewan. Compare bids, ask the right questions, review experience, check job scope, and find local help for home repairs.",
    badge: "Homeowner hiring guide",
    readTime: "8 min read",
    intro:
      "Hiring a handyman in Saskatchewan is easier when you know what to ask, what details to include, and how to compare local options before choosing someone for your home repair or maintenance job.",
    sections: [
      {
        heading: "Start by describing the job clearly",
        paragraphs: [
          "The first step to hiring a handyman in Saskatchewan is being clear about the work you need done. A handyman can only give a useful response if they understand the actual job. Instead of writing something vague like “I need repairs,” explain the task in practical terms. For example, say that you need a TV mounted on drywall in a living room, a dresser assembled from a boxed furniture kit, a leaky faucet checked under the bathroom sink, or a small drywall hole patched and painted.",
          "Clear job descriptions help local handymen decide whether the work matches their skills, tools, schedule, and experience. They also help you avoid back-and-forth messages that waste time. If the job involves several small tasks, list them together. For example, you might need furniture assembly, shelf installation, drywall touch-ups, and a light fixture replaced. Grouping related tasks can make the job easier to understand and more worthwhile for a handyman to review.",
          "Photos are also helpful. A photo of the wall where the TV will be mounted, the damaged drywall, the boxed furniture, the leaking fixture, or the yard area can give a handyman a better idea of the job before they respond. On SaskHandy, homeowners can post the details of the project so local service providers can review the scope and decide whether to respond.",
        ],
      },
      {
        heading: "Know what type of handyman service you need",
        paragraphs: [
          "Handyman services can cover many practical home jobs, but not every handyman does every type of work. Some focus on furniture assembly, TV mounting, shelving, and small installations. Others may be more comfortable with drywall repair, painting, yard work, minor plumbing help, or general maintenance. Before hiring, think about the category your job fits into and whether it requires specialized qualifications.",
          "For example, replacing a shower head, fixing a dripping faucet, or swapping a simple fixture may be different from major plumbing work. Installing a light fixture may be different from adding new wiring or working on an electrical panel. Some plumbing and electrical jobs may require a properly qualified or licensed professional. Being clear about the type of work helps protect you and helps the handyman understand whether they are the right person for the job.",
          "SaskHandy is built for common home jobs like furniture assembly, TV mounting, drywall patching, painting, yard work, fixture replacement, minor repairs, and seasonal maintenance. If your project is complex, unsafe, permit-related, or beyond a simple repair, you should choose a properly qualified professional for that work.",
        ],
      },
      {
        heading: "Compare bids beyond price",
        paragraphs: [
          "Price matters, but it should not be the only thing you compare when hiring a handyman. A lower bid may look attractive, but you should also consider experience, availability, communication, the details included in the bid, and whether the person seems to understand the job. A clear bid should explain what is included, when the handyman can complete the work, and whether materials are included or separate.",
          "For example, if you post a painting touch-up job, one handyman may include sanding, patching, priming, and painting, while another may only include applying paint. If you post a TV mounting job, one response may include bracket installation and cable management, while another may only include basic mounting. Comparing the details helps you understand what you are actually paying for.",
          "When using SaskHandy, homeowners can compare responses in one place instead of trying to manage scattered messages from different platforms. This makes it easier to review pricing, ask follow-up questions, and choose the person who seems like the best fit for the work.",
        ],
      },
      {
        heading: "Ask the right questions before accepting a bid",
        paragraphs: [
          "Before accepting a bid, ask a few practical questions. You can ask whether the handyman has done similar work before, whether they have the required tools, whether they need you to buy materials, how long the job should take, and whether there are any extra costs you should know about. These questions are simple, but they can prevent misunderstandings.",
          "For furniture assembly, ask if they have experience with the brand or item type. For TV mounting, ask if they can work with your wall type and bracket. For drywall repair, ask whether sanding, priming, and paint matching are included. For yard work, ask whether debris removal is included. For minor plumbing or electrical help, ask whether the task is within their skill level and whether a licensed professional may be needed.",
          "Good communication before the job usually leads to a smoother experience during the job. A handyman who answers clearly and asks useful questions is often easier to work with than someone who gives vague replies.",
        ],
      },
      {
        heading: "Check timing and availability",
        paragraphs: [
          "Availability is a major part of hiring a handyman. Some jobs are flexible, while others are time-sensitive. A move-in furniture assembly job, rental unit repair, leaky fixture, or seasonal cleanup may need to be completed quickly. When posting your job, include your preferred timeline so handymen can respond honestly.",
          "It is also helpful to mention whether someone will be home, whether parking is available, and whether the work area is easy to access. These details are especially useful for apartments, condos, rental units, basement suites, or homes with limited access.",
          "If you need the work done by a certain date, say that clearly. A handyman may be interested in the job but unavailable during your preferred window. Clear timing helps both sides avoid wasted conversations.",
        ],
      },
      {
        heading: "Prepare the area before the handyman arrives",
        paragraphs: [
          "Once you hire someone, prepare the work area. Move furniture if possible, clear clutter, make sure pets are safely away from the work area, and have any purchased materials ready. If the job involves furniture assembly, keep the boxes, hardware, and instructions together. If the job involves TV mounting, have the mount and TV ready. If the job involves painting or drywall repair, make sure the damaged area is visible and accessible.",
          "Preparation can reduce the time required and make the job easier. It also shows respect for the handyman’s time. If there are special instructions, building rules, parking details, or access codes, share them before the appointment.",
          "For rental properties or homes where you will not be present, make sure access is arranged clearly. Miscommunication about access can delay the job and frustrate both sides.",
        ],
      },
      {
        heading: "Use SaskHandy to make local hiring easier",
        paragraphs: [
          "SaskHandy is designed to help Saskatchewan homeowners find local help for everyday home jobs. Instead of relying only on broad searches, word of mouth, or scattered listings, you can post your job, describe the work, compare bids, and manage communication in one place.",
          "Whether you need handyman services in Saskatoon, Regina, Moose Jaw, Prince Albert, Warman, Martensville, or another Saskatchewan community, a clear job post gives local handymen a better chance to understand your needs and respond with useful information.",
          "The best hiring process is simple: describe the job clearly, include photos when helpful, compare more than just price, ask practical questions, confirm timing, and choose someone who fits the work. That approach makes it easier to hire with confidence and get your home repair or maintenance job completed properly.",
        ],
      },
    ],
    relatedLinks: [
      { href: "/saskatchewan-handyman-services", label: "Saskatchewan Handyman Services" },
      { href: "/saskatoon-handyman-services", label: "Saskatoon Handyman Services" },
      { href: "/regina-handyman-services", label: "Regina Handyman Services" },
      { href: "/furniture-assembly-saskatchewan", label: "Furniture Assembly Saskatchewan" },
      { href: "/tv-mounting-saskatchewan", label: "TV Mounting Saskatchewan" },
      { href: "/plumbing-repairs-saskatchewan", label: "Plumbing Repairs Saskatchewan" },
    ],
  },

  "small-home-jobs-you-should-not-put-off": {
    title: "Small Home Jobs You Should Not Put Off",
    pageTitle: "Small Home Jobs You Should Not Put Off | SaskHandy",
    metaDescription:
      "Small home repairs can become bigger problems if ignored. Learn which home jobs Saskatchewan homeowners should handle early, from leaks to drywall repairs.",
    badge: "Home repair tips",
    readTime: "7 min read",
    intro:
      "Small home jobs are easy to ignore, but many of them become more expensive, more frustrating, or more noticeable when they sit unfinished for too long.",
    sections: [
      {
        heading: "Why small home jobs matter",
        paragraphs: [
          "Most homeowners have a list of small jobs that never seem urgent enough to handle right away. A loose handle, dripping faucet, small drywall hole, damaged fence board, unmounted shelf, scuffed wall, running toilet, or messy yard can sit for weeks or months. The problem is that small repairs often affect how a home feels every day.",
          "A home does not need to be falling apart for maintenance to matter. Small unfinished jobs can make a space feel cluttered, neglected, or frustrating. They can also make larger future projects harder. A small leak can damage a cabinet. A small drywall hole can become more noticeable. A loose railing or fixture can become a safety issue. A clogged gutter can contribute to water problems.",
          "SaskHandy helps Saskatchewan homeowners post these practical home jobs and connect with local help before the work becomes more stressful.",
        ],
      },
      {
        heading: "Leaky faucets and running toilets",
        paragraphs: [
          "Plumbing issues are some of the most important small jobs to handle early. A leaky faucet may seem minor, but it can waste water, stain fixtures, and become more annoying over time. A running toilet can also waste water and create daily frustration. These issues are easy to ignore because they often start small, but they rarely fix themselves.",
          "Homeowners should pay attention to dripping faucets, loose sink fixtures, slow drains, running toilets, leaking supply lines, and moisture under cabinets. Some plumbing work may require a licensed plumber, especially when the issue is complex, hidden, or major. But smaller fixture replacement and repair-style jobs are common reasons homeowners look for local help.",
          "Posting the issue clearly on SaskHandy can help local service providers understand whether the job is a simple repair, a fixture replacement, or something that needs a specialist.",
        ],
      },
      {
        heading: "Drywall holes, dents, and wall damage",
        paragraphs: [
          "Drywall damage is another job homeowners often delay. Nail holes, dents, cracks, scuffs, and larger patches can make a room feel unfinished. These repairs are especially important before moving out, selling a home, preparing a rental unit, or refreshing a room.",
          "Small drywall damage can also stand out more after painting, moving furniture, or changing lighting. A hallway dent, basement wall patch, door handle hole, or damaged corner can make an otherwise clean room look neglected. Drywall repair often involves patching, sanding, priming, and painting, so it is worth explaining the full scope when posting the job.",
          "If several rooms need touch-ups, group them into one job. A handyman may be more interested in a project that includes multiple patches and paint touch-ups instead of one tiny hole.",
        ],
      },
      {
        heading: "Loose fixtures, shelves, and hardware",
        paragraphs: [
          "Loose fixtures can become bigger problems when ignored. A loose towel bar, cabinet handle, door hinge, shelf, railing, closet rod, or curtain rod can damage the wall or surrounding area if it keeps being used. Small hardware problems can also make a home feel less functional.",
          "These jobs are often quick for someone with the right tools, but frustrating for homeowners who do not have anchors, screws, drills, levels, or the time to fix them properly. If you have several loose items around the home, combine them into one handyman job.",
          "When posting the job, include what needs to be tightened, replaced, mounted, or repaired. Photos help because the handyman can see the wall type, fixture style, and possible hardware needed.",
        ],
      },
      {
        heading: "TV mounting and furniture assembly",
        paragraphs: [
          "TV mounting and furniture assembly are not always repairs, but they are common jobs homeowners put off. A boxed dresser, bed frame, desk, or shelving unit can sit unfinished for weeks. A TV can stay on the floor or on a temporary stand because mounting it feels stressful.",
          "These jobs matter because they affect how usable your space feels. A mounted TV can make a living room, bedroom, or basement look cleaner. Properly assembled furniture can make a bedroom, office, or rental unit functional. Waiting too long often creates clutter and frustration.",
          "When posting these jobs, include the item type, brand, room location, TV size, bracket type, wall type, and whether the furniture or mount has already been purchased.",
        ],
      },
      {
        heading: "Gutter cleaning, fence repair, and yard cleanup",
        paragraphs: [
          "Outdoor maintenance is easy to delay because it is seasonal. In Saskatchewan, spring cleanup, fall cleanup, branch removal, gutter cleaning, fence repair, deck maintenance, and yard tidy-up can become bigger tasks when left too long. Weather changes can also make the timing more important.",
          "Clogged gutters can cause water overflow and exterior maintenance problems. Loose fence boards can worsen with wind and weather. Yard debris can make outdoor spaces harder to use. Fall cleanup can become harder after snow arrives. These are practical jobs that often benefit from local help.",
          "If you need outdoor maintenance, include details like yard size, number of gutters, fence damage, debris removal needs, tool availability, and whether hauling is required.",
        ],
      },
      {
        heading: "Paint touch-ups and small room refreshes",
        paragraphs: [
          "Painting is another job that can change how a home feels quickly. A full renovation may not be necessary, but paint touch-ups, trim painting, one-room painting, or covering scuffs can make a space feel cleaner. This is especially useful before listing a property, welcoming guests, setting up a rental, or moving into a new home.",
          "Paint jobs are easier to quote when the scope is clear. Include the room size, number of walls, paint colour, whether paint is supplied, whether patching is needed, and whether trim or doors are included.",
          "Small painting jobs can pair well with drywall repair. If walls need patching and painting, mention both in the same post so the handyman understands the full project.",
        ],
      },
      {
        heading: "Handle small jobs before they pile up",
        paragraphs: [
          "The easiest way to manage home maintenance is to deal with small jobs before they become a long list. Once several small repairs pile up, the work feels more overwhelming and easier to avoid. Posting a bundled handyman job can help you get multiple tasks done at once.",
          "SaskHandy is built for these everyday home jobs across Saskatchewan. Homeowners can post repair, assembly, mounting, yard work, painting, drywall, plumbing help, electrical help, and maintenance tasks in one place.",
          "If you have been putting off small home jobs, start by listing everything that needs attention. Then group related tasks together and post a clear job. A little organization can help you move from a growing to-do list to a home that feels more complete.",
        ],
      },
    ],
    relatedLinks: [
      { href: "/drywall-painting-saskatchewan", label: "Drywall and Painting Saskatchewan" },
      { href: "/plumbing-repairs-saskatchewan", label: "Plumbing Repairs Saskatchewan" },
      { href: "/yard-work-saskatchewan", label: "Yard Work Saskatchewan" },
      { href: "/tv-mounting-saskatchewan", label: "TV Mounting Saskatchewan" },
      { href: "/furniture-assembly-saskatchewan", label: "Furniture Assembly Saskatchewan" },
      { href: "/saskatchewan-handyman-services", label: "Saskatchewan Handyman Services" },
    ],
  },

  "what-homeowners-should-ask-before-accepting-a-bid": {
    title: "What Homeowners Should Ask Before Accepting a Bid",
    pageTitle: "What Homeowners Should Ask Before Accepting a Bid | SaskHandy",
    metaDescription:
      "Before accepting a handyman bid, ask about scope, pricing, materials, timing, experience, cleanup, and qualifications. Use this homeowner checklist.",
    badge: "Hiring checklist",
    readTime: "8 min read",
    intro:
      "Before accepting a handyman bid, homeowners should ask a few simple questions about scope, pricing, materials, timing, experience, cleanup, and expectations.",
    sections: [
      {
        heading: "Make sure the scope is clear",
        paragraphs: [
          "Before accepting a bid, the first question is whether the handyman clearly understands the scope of the job. Scope means exactly what work is included and what is not included. A bid for drywall repair may include patching but not painting. A bid for TV mounting may include the bracket installation but not cable management. A bid for yard work may include cleanup but not hauling debris away.",
          "Ask the handyman to confirm what they are including in the price. You do not need a complicated contract for every small job, but you should have a clear written understanding inside your messages. This protects both the homeowner and the handyman.",
          "If the job has multiple parts, list each task and ask the handyman to confirm them. For example: assemble one dresser, mount one TV, install two shelves, patch one drywall hole, and touch up paint. Clear scope prevents confusion later.",
        ],
      },
      {
        heading: "Ask whether materials are included",
        paragraphs: [
          "Materials can create confusion if they are not discussed before the job starts. Some jobs require screws, anchors, paint, drywall compound, replacement parts, faucet parts, brackets, caulking, bags, or other supplies. The bid may or may not include those materials.",
          "Ask whether you need to purchase materials before the appointment. For furniture assembly, the furniture and hardware usually come in the box. For TV mounting, you may need to provide the mount. For painting, you may need to provide the paint. For plumbing fixture replacement, you may need to provide the new fixture.",
          "If the handyman is supplying materials, ask whether that cost is included in the bid or added separately. This helps avoid surprises when the work is finished.",
        ],
      },
      {
        heading: "Confirm timing and availability",
        paragraphs: [
          "Timing matters, especially for move-in jobs, rental repairs, leaks, seasonal cleanup, or work that needs to be completed before guests arrive. Before accepting a bid, ask when the handyman is available and how long the job is expected to take.",
          "Some jobs can be completed in one visit. Others may require drying time, paint matching, extra materials, or a second visit. Drywall repair and painting, for example, may involve patching, sanding, priming, and painting. Yard work may depend on weather. Fixture replacement may depend on having the correct part.",
          "Be clear about your deadline. If the work must be done by a certain date, say that before accepting the bid.",
        ],
      },
      {
        heading: "Ask about similar experience",
        paragraphs: [
          "You do not need to overcomplicate the hiring process, but it is reasonable to ask whether the handyman has done similar work before. Experience matters for jobs like TV mounting, drywall patching, furniture assembly, fixture replacement, painting, fence repair, and minor plumbing help.",
          "For TV mounting, ask if they have mounted a similar TV size or bracket type. For furniture assembly, ask if they have built similar items. For drywall repair, ask if they can handle patching and finishing. For plumbing or electrical help, ask whether the task is within their skill level and whether a licensed professional may be required.",
          "A good handyman should be honest about what they can and cannot do. That honesty is better than accepting a job that is outside their experience.",
        ],
      },
      {
        heading: "Clarify cleanup and disposal",
        paragraphs: [
          "Cleanup is often forgotten until the job is done. Before accepting a bid, ask whether cleanup is included. For furniture assembly, this might include breaking down boxes or gathering packaging. For yard work, it may include bagging leaves or hauling debris. For drywall repair, it may include sanding dust cleanup. For painting, it may include protecting floors and cleaning the work area.",
          "Disposal is different from cleanup. A handyman may clean the work area but not haul away garbage, branches, old fixtures, or packaging. If you need removal, say that clearly and ask if it is included.",
          "This is especially important for yard cleanup, fence repair, gutter cleaning, rental property maintenance, and move-out jobs.",
        ],
      },
      {
        heading: "Check whether the job needs a specialist",
        paragraphs: [
          "Some jobs should be handled by a properly qualified professional. This is especially important for complex plumbing, electrical, structural, gas, roofing, or permit-related work. A handyman may be suitable for small repairs and practical tasks, but not every home job should be treated the same way.",
          "For electrical work, new wiring, panel work, unsafe circuits, or permit-related changes may require a licensed electrician. For plumbing, major leaks, water line changes, sewer issues, or complex system problems may require a licensed plumber. When in doubt, ask the person bidding whether the job is appropriate for them or whether you should hire a specialist.",
          "A reliable service provider should not pressure you into using them for work they are not qualified to do.",
        ],
      },
      {
        heading: "Compare communication, not just cost",
        paragraphs: [
          "The cheapest bid is not always the best choice. Good communication can save you time, stress, and misunderstanding. Pay attention to whether the handyman answers your questions, explains what is included, asks for useful details, and responds clearly.",
          "A slightly higher bid from someone who understands the job may be better than a lower bid with vague answers. For example, if you are hiring someone for drywall repair and painting, a clear response about patching, sanding, priming, and paint matching is more useful than a low price with no details.",
          "SaskHandy gives homeowners a way to compare bids and messages in one place, making it easier to choose based on fit instead of price alone.",
        ],
      },
      {
        heading: "Confirm the final details before work begins",
        paragraphs: [
          "Before the job starts, confirm the date, time, address or area, parking instructions, materials, price, and scope. If you live in an apartment, condo, or rental, confirm any building rules or permission requirements. If the job is outdoors, confirm weather expectations. If pets are in the home, plan how they will be kept away from the work area.",
          "These details may feel small, but they help the appointment go smoothly. The more organized you are before the job, the easier it is for the handyman to complete the work properly.",
          "A good bid should lead to a clear plan. Once the scope, materials, timing, price, and expectations are confirmed, you can move forward with more confidence.",
        ],
      },
    ],
    relatedLinks: [
      { href: "/saskatchewan-handyman-services", label: "Saskatchewan Handyman Services" },
      { href: "/saskatoon-handyman-services", label: "Saskatoon Handyman Services" },
      { href: "/regina-handyman-services", label: "Regina Handyman Services" },
      { href: "/plumbing-repairs-saskatchewan", label: "Plumbing Repairs Saskatchewan" },
      { href: "/electrical-help-saskatchewan", label: "Electrical Help Saskatchewan" },
      { href: "/drywall-painting-saskatchewan", label: "Drywall and Painting Saskatchewan" },
    ],
  },
};

export default function BlogArticlePage() {
  const {isAuthenticated,user}=useAuth();
  const params = useParams();
  const slug = params.slug ?? "";
  const article = Object.prototype.hasOwnProperty.call(articles, slug)
    ? articles[slug]
    : undefined;

  useEffect(() => {
    const siteUrl = "https://saskhandy.com";
    const previousTitle = document.title;
    const cleanups: (() => void)[] = [];

    const setMeta = (
      attrName: "name" | "property",
      attrValue: string,
      content: string
    ) => {
      const selector = `meta[${attrName}="${attrValue}"]`;
      const existing = document.head.querySelector<HTMLMetaElement>(selector);
      const element = existing ?? document.createElement("meta");
      const previousContent = existing?.getAttribute("content") ?? null;

      if (!existing) {
        element.setAttribute(attrName, attrValue);
        document.head.appendChild(element);
      }

      element.setAttribute("content", content);

      cleanups.push(() => {
        if (!existing) {
          element.remove();
        } else if (previousContent === null) {
          element.removeAttribute("content");
        } else {
          element.setAttribute("content", previousContent);
        }
      });
    };

    const existingCanonical =
      document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const previousCanonicalHref =
      existingCanonical?.getAttribute("href") ?? null;

    const pageTitle = article?.pageTitle ?? "Blog Article Not Found | SaskHandy";
    const description =
      article?.metaDescription ??
      "The requested SaskHandy article could not be found. Explore our blog for home repair and hiring guides.";

    document.title = pageTitle;

    setMeta("name", "description", description);
    setMeta(
      "name",
      "robots",
      article ? "index, follow, max-image-preview:large" : "noindex, follow"
    );
    setMeta("property", "og:title", pageTitle);
    setMeta("property", "og:description", description);
    setMeta("property", "og:type", article ? "article" : "website");
    setMeta("property", "og:site_name", "SaskHandy");
    setMeta("name", "twitter:title", pageTitle);
    setMeta("name", "twitter:description", description);

    if (article) {
      const canonicalUrl = `${siteUrl}/blog/${encodeURIComponent(slug)}`;
      const canonical = existingCanonical ?? document.createElement("link");

      if (!existingCanonical) {
        canonical.rel = "canonical";
        document.head.appendChild(canonical);
      }

      canonical.setAttribute("href", canonicalUrl);
      setMeta("property", "og:url", canonicalUrl);
      if (article.datePublished) setMeta("property", "article:published_time", article.datePublished);
      if (article.dateModified) setMeta("property", "article:modified_time", article.dateModified);

      // Reuse the prerendered script on hydration; remove it when navigating away.
      const schema = document.getElementById("saskhandy-blog-schema") ?? document.createElement("script");
      schema.id = "saskhandy-blog-schema";
      schema.setAttribute("type", "application/ld+json");
      schema.textContent = JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "BlogPosting",
            "@id": `${canonicalUrl}#article`,
            url: canonicalUrl,
            mainEntityOfPage: { "@type": "WebPage", "@id": canonicalUrl },
            headline: article.title,
            description: article.metaDescription,
            inLanguage: "en-CA",
            publisher: { "@type": "Organization", "@id": `${siteUrl}/#organization`, name: "SaskHandy", url: `${siteUrl}/` },
            ...(article.datePublished ? { datePublished: article.datePublished } : {}),
            ...(article.dateModified ? { dateModified: article.dateModified } : {}),
          },
          {
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${siteUrl}/` },
              { "@type": "ListItem", position: 2, name: "Blog", item: `${siteUrl}/blog` },
              { "@type": "ListItem", position: 3, name: article.title, item: canonicalUrl },
            ],
          },
        ],
      });
      if (!schema.isConnected) document.head.appendChild(schema);
      cleanups.push(() => schema.remove());

      cleanups.push(() => {
        if (!existingCanonical) {
          canonical.remove();
        } else if (previousCanonicalHref === null) {
          canonical.removeAttribute("href");
        } else {
          canonical.setAttribute("href", previousCanonicalHref);
        }
      });
    } else {
      // Do not inherit another page's canonical or social URL.
      const canonicalParent = existingCanonical?.parentNode;
      const canonicalNextSibling = existingCanonical?.nextSibling;
      existingCanonical?.remove();

      const existingOgUrl =
        document.head.querySelector<HTMLMetaElement>('meta[property="og:url"]');
      const ogUrlParent = existingOgUrl?.parentNode;
      const ogUrlNextSibling = existingOgUrl?.nextSibling;
      existingOgUrl?.remove();

      cleanups.push(() => {
        if (existingCanonical && canonicalParent) {
          canonicalParent.insertBefore(
            existingCanonical,
            canonicalNextSibling?.parentNode === canonicalParent
              ? canonicalNextSibling
              : null
          );
        }

        if (existingOgUrl && ogUrlParent) {
          ogUrlParent.insertBefore(
            existingOgUrl,
            ogUrlNextSibling?.parentNode === ogUrlParent
              ? ogUrlNextSibling
              : null
          );
        }
      });
    }

    return () => {
      for (const cleanup of cleanups.reverse()) {
        cleanup();
      }
      document.title = previousTitle;
    };
  }, [article, slug]);

  if (!article) {
    return (
      <div className="min-h-screen bg-white text-slate-900">
        <header className="border-b border-slate-200 bg-white">
          <div className="container flex items-center justify-between py-4">
            <Link href="/" className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-700 text-white">
                <Hammer className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xl font-bold tracking-tight">SaskHandy</div>
                <div className="text-sm text-slate-500">Local help for home jobs</div>
              </div>
            </Link>
          </div>
        </header>

        <main className="container py-20">
          <div className="mx-auto max-w-2xl text-center">
            <h1 className="text-4xl font-bold tracking-tight text-slate-950">
              Blog article not found
            </h1>
            <p className="mt-4 text-slate-600">
              The article you are looking for does not exist yet.
            </p>
            <div className="mt-8">
              <Button asChild className="rounded-full bg-emerald-700 hover:bg-emerald-800">
                <Link href="/blog">Back to Blog</Link>
              </Button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const professional=article.badge==="Professional guide";
  const ctaHref=professional?"/handyman-jobs-saskatoon":(isAuthenticated&&user?.userType==="homeowner"?"/post-job":"/sign-up");
  const ctaLabel=professional?"Find local handyman work":"Request local help";
  const start=()=>{if(!professional){if(ctaHref==="/sign-up")saveRequestStart("");trackGrowth("job_request_start","homeowner");}};
  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="container flex items-center justify-between py-4">
          <Link href="/" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-700 text-white">
              <Hammer className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xl font-bold tracking-tight">SaskHandy</div>
              <div className="text-sm text-slate-500">Local help for home jobs</div>
            </div>
          </Link>

          <Button asChild className="rounded-full bg-emerald-700 hover:bg-emerald-800">
            <Link href={ctaHref} onClick={start}>{ctaLabel}</Link>
          </Button>
        </div>
      </header>

      <main>
        <section className="bg-[#f7faf8]">
          <div className="container py-16 md:py-20">
            <div className="mx-auto max-w-4xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-4 py-2 text-sm font-medium text-emerald-800">
                <Calendar className="h-4 w-4" />
                {article.badge} · {article.readTime}
              </div>

              <h1 className="mt-6 text-4xl font-bold tracking-tight text-slate-950 md:text-5xl">
                {article.title}
              </h1>

              {(article.datePublished || article.dateModified) && (
                <p className="mt-4 text-sm text-slate-600">
                  {article.datePublished && <>Published <time dateTime={article.datePublished}>{article.datePublished}</time></>}
                  {article.datePublished && article.dateModified && " · "}
                  {article.dateModified && <>Updated <time dateTime={article.dateModified}>{article.dateModified}</time></>}
                </p>
              )}
              <p className="mt-6 text-lg leading-8 text-slate-600">{article.intro}</p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild className="rounded-full bg-emerald-700 hover:bg-emerald-800">
                  <Link href={ctaHref} onClick={start}>
                    {ctaLabel}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>

                <Button asChild variant="outline" className="rounded-full">
                  <Link href="/blog">Back to Blog</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        <article className="bg-white">
          <div className="container py-16">
            <div className="mx-auto max-w-3xl">
              <div className="space-y-12">
                {article.sections.map((section) => (
                  <section key={section.heading}>
                    <h2 className="text-2xl font-bold tracking-tight text-slate-950">
                      {section.heading}
                    </h2>

                    <div className="mt-5 space-y-5">
                      {section.paragraphs.map((paragraph) => {
                        // Editorial source lines use "Source title: https://..." format.
                        const source = paragraph.match(/^(.+?):\s+(https:\/\/[^\s]+)$/);
                        return (
                          <p key={paragraph} className="text-base leading-8 text-slate-600">
                            {source ? (
                              <a href={source[2]} className="text-emerald-800 underline underline-offset-4 break-words">
                                {source[1]}
                              </a>
                            ) : paragraph}
                          </p>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            </div>
          </div>
        </article>

        <section className="border-t border-slate-200 bg-[#f7faf8]">
          <div className="container py-16">
            <div className="mx-auto max-w-4xl">
              <h2 className="text-3xl font-bold tracking-tight text-slate-950">
                Related SaskHandy pages
              </h2>

              <p className="mt-4 text-slate-600 leading-8">
                Explore related services and guides.
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                {article.relatedLinks.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="rounded-full border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-700 hover:border-emerald-300 hover:text-emerald-800"
                  >
                    {link.label}
                  </Link>
                ))}
              </div>

              <div className="mt-10 rounded-[32px] bg-emerald-700 px-6 py-10 text-center text-white">
                <h2 className="text-2xl font-bold tracking-tight">
                  {professional?"Ready to put your skills to work?":"Need help with a home repair or small job?"}
                </h2>

                <p className="mx-auto mt-4 max-w-2xl leading-8 text-emerald-50">
                  {professional?"Explore local requests, complete your professional profile and use Quick Quotes for customers you already serve.":"Describe the work, review available quotes and compare local profiles before choosing."}
                </p>

                <div className="mt-7">
                  <Button
                    asChild
                    size="lg"
                    className="rounded-full bg-white text-emerald-800 hover:bg-emerald-50"
                  >
                    <Link href={ctaHref} onClick={start}>{ctaLabel}</Link>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
