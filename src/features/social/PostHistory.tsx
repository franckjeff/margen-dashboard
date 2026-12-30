import { SentenceHistory } from "../../components/SentenceHistory";
import { postSentence } from "./postSteps";

const FIELDS = {
  post_date: "Date",
  post_time: "Time",
  event: "Event",
  title: "Title",
  type: "Type",
  category: "Category",
  ratio: "Ratio",
  pictures: "Pictures",
  caption: "Caption",
  hashtags: "Hashtags",
  mentions: "Accounts to tag",
  product_name: "Product",
  product_link: "Product link",
  internal_notes: "Internal notes",
  posted_link: "Instagram link",
};

export const PostHistory = ({ postId }: { postId: string }) => <SentenceHistory column="social_post_id" id={postId} fields={FIELDS} sentence={postSentence} />;
