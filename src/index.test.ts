import { describe, expect, it } from "vitest";
import {
  descriptionFromPublisher,
  labelsFromPublisher,
  listLimit,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parsePublisherSubjectId,
  priorityFromPublisher,
  publisherId,
  publisherSubjectId,
  shortPublisherId,
  statusFromPublisher,
  subjectFromPublisher,
  titleFromPublisher,
  toIso,
} from "./index";

const config = {
  apiUrl: "https://api.openalex.org",
  search: "Springer Nature",
  limit: 25,
};

const publisher = {
  id: "https://openalex.org/P4310319965",
  display_name: "Springer Nature",
  alternate_titles: ["Apress", "Springer Nature Group"],
  country_codes: ["DE"],
  hierarchy_level: 0,
  parent_publisher: null,
  works_count: 2793317,
  cited_by_count: 39146070,
  summary_stats: { h_index: 1177, i10_index: 627310, "2yr_mean_citedness": 2.44 },
  ids: {
    openalex: "https://openalex.org/P4310319965",
    ror: "https://ror.org/0117jxy09",
    wikidata: "https://www.wikidata.org/entity/Q21096327",
  },
  counts_by_year: [{ year: 2025, works_count: 106629, cited_by_count: 168099 }],
  sources_api_url: "https://api.openalex.org/sources?filter=host_organization.id:P4310319965",
  created_date: "2023-01-01",
  updated_date: "2026-05-30T04:05:05Z",
};

describe("OpenAlex publisher helpers", () => {
  it("builds ids", () => {
    expect(publisherId(publisher)).toBe("https://openalex.org/P4310319965");
    expect(shortPublisherId(publisher.id)).toBe("P4310319965");
    expect(publisherSubjectId(publisher.id)).toBe("openalex.publisher:https%3A%2F%2Fopenalex.org%2FP4310319965");
    expect(parsePublisherSubjectId("openalex.publisher:https%3A%2F%2Fopenalex.org%2FP4310319965")).toBe(publisher.id);
    expect(parsePublisherSubjectId("P4310319965")).toBe("P4310319965");
  });

  it("maps publishers to subjects", () => {
    const subject = subjectFromPublisher(config, publisher, "2026-05-30T08:00:00Z");
    expect(subject.id).toBe("openalex.publisher:https%3A%2F%2Fopenalex.org%2FP4310319965");
    expect(subject.kind).toBe("openalex.publisher");
    expect(subject.title).toBe("Springer Nature");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("top-level");
    expect(subject.assignee).toBe("DE");
    expect(subject.url).toBe("https://openalex.org/P4310319965");
    expect(subject.priority).toBe(1);
    expect(subject.custom?.short_id).toBe("P4310319965");
    expect(subject.custom?.ids).toEqual(publisher.ids);
  });

  it("extracts publisher fields", () => {
    expect(titleFromPublisher(publisher)).toBe("Springer Nature");
    expect(descriptionFromPublisher(publisher)).toBe("DE | works:2793317 | citations:39146070 | h-index:1177");
    expect(nativeStatus(publisher)).toBe("top-level");
    expect(nativeStatus({ ...publisher, hierarchy_level: 1 })).toBe("hierarchy-level-1");
    expect(statusFromPublisher({})).toBe("ready");
    expect(priorityFromPublisher({ ...publisher, cited_by_count: 1200000 })).toBe(2);
    expect(priorityFromPublisher({ ...publisher, cited_by_count: 10 })).toBe(3);
    expect(priorityFromPublisher({ ...publisher, works_count: 0, cited_by_count: 0 })).toBe(4);
  });

  it("labels and filters publishers", () => {
    expect(labelsFromPublisher(config, publisher)).toEqual([
      "openalex",
      "publisher",
      "top-level",
      "search:springer-nature",
      "hierarchy:0",
      "country:de",
      "ror",
      "wikidata",
    ]);
    expect(matchesConfiguredFilters({ ...config, localQuery: "apress" }, publisher)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "Q21096327" }, publisher)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "does-not-match" }, publisher)).toBe(false);
    expect(matchesFilters(config, publisher, { labels_all: ["openalex", "wikidata"] })).toBe(true);
  });

  it("normalizes timestamps and limits", () => {
    expect(toIso("2023-01-01")).toBe("2023-01-01T00:00:00.000Z");
    expect(toIso(undefined)).toBeUndefined();
    expect(listLimit({ limit: 5 }, 25)).toBe(5);
    expect(listLimit({ limit: 200 }, 25)).toBe(25);
  });
});
