export type AccountantReview = {
  id: string;
  name: string;
  role: string;
  firm: string;
  location: string;
  photo: string;
  /** Short SEO-friendly topic the review targets */
  topic: string;
  quote: string;
  rating: number;
};

/** Practice reviews used in UI and Review JSON-LD */
export const ACCOUNTANT_REVIEWS: AccountantReview[] = [
  {
    id: "priya",
    name: "Priya Nair",
    role: "Practice manager",
    firm: "Nair & Co Accountants",
    location: "Birmingham",
    photo: "/reviews/review-priya.png",
    topic: "MTD VAT and multi-client practice software",
    quote:
      "Filing week used to be chaos with five different logins and a deadline spreadsheet nobody kept updated. Having VAT, CT600 and payroll in one place has saved our team hours every month.",
    rating: 5,
  },
  {
    id: "james",
    name: "James Okonkwo",
    role: "Partner",
    firm: "Okonkwo Partners",
    location: "London",
    photo: "/reviews/review-james.png",
    topic: "CT600 corporation tax filing software for accountants",
    quote:
      "I like that my juniors can prepare a return and leave it ready for me to check before anything goes to HMRC. It is simple, clear, and gives me proper sign-off without slowing the team down.",
    rating: 5,
  },
  {
    id: "amira",
    name: "Amira Khan",
    role: "Sole practitioner",
    firm: "Amira Khan Accountancy",
    location: "Leicester",
    photo: "/reviews/review-amira.png",
    topic: "Self Assessment and VAT software for sole practitioners",
    quote:
      "As a one-person practice, I don't have time to type the same figures twice. Uploading bank statements straight into Self Assessment and VAT has genuinely taken the stress out of January.",
    rating: 5,
  },
  {
    id: "tom",
    name: "Tom Reynolds",
    role: "Payroll lead",
    firm: "Northgate Practice",
    location: "Leeds",
    photo: "/reviews/review-tom.png",
    topic: "PAYE RTI and FPS payroll filing software",
    quote:
      "Running payroll from the same client record as the rest of our work makes payday much smoother. No more exporting files from one app and hoping they upload properly to another.",
    rating: 5,
  },
  {
    id: "sarah",
    name: "Sarah Whitfield",
    role: "Office manager",
    firm: "Whitfield Family Practice",
    location: "Bristol",
    photo: "/reviews/review-sarah.png",
    topic: "UK accountant software with filing deadlines",
    quote:
      "Seeing upcoming VAT and Companies House deadlines right next to each client means I'm not constantly chasing staff for updates. Easily the calmest filing season we've had.",
    rating: 5,
  },
  {
    id: "daniel",
    name: "Daniel Park",
    role: "Senior accountant",
    firm: "Park & Hale LLP",
    location: "Manchester",
    photo: "/reviews/review-daniel.png",
    topic: "Companies House confirmation statement software for accountants",
    quote:
      "We used to keep confirmation statements and year-end accounts in a completely separate tool from CT600. Having Companies House and HMRC side by side just makes sense.",
    rating: 5,
  },
];
