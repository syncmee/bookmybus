import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SearchForm } from "./search-form";
import type { City } from "@/lib/api/types";

vi.mock("@/hooks/use-cities",()=>({useCitySearch:()=>({data:[],isFetching:false})}));
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

const delhi: City = { id: "delhi", name: "Delhi", state: "Delhi" };
const jaipur: City = { id: "jaipur", name: "Jaipur", state: "Rajasthan" };

beforeEach(() => {
  push.mockReset();
});

describe("SearchForm", () => {
  it("navigates to /search with route params for a valid query", async () => {
    const user = userEvent.setup();
    render(
      <SearchForm
        variant="inline"
        defaults={{ from: delhi, to: jaipur, date: "2099-01-01" }}
      />
    );
    await user.click(screen.getByRole("button", { name: /search buses/i }));
    await waitFor(() => {
      expect(push).toHaveBeenCalledTimes(1);
    });
    const url = push.mock.calls[0]![0] as string;
    expect(url).toContain("/search?");
    expect(url).toContain("from=delhi");
    expect(url).toContain("to=jaipur");
    expect(url).toContain("date=2099-01-01");
    expect(url).toContain("fromName=Delhi");
  });

  it("refuses a route where both cities are the same", async () => {
    const user = userEvent.setup();
    render(
      <SearchForm
        variant="inline"
        defaults={{ from: delhi, to: delhi, date: "2099-01-01" }}
      />
    );
    await user.click(screen.getByRole("button", { name: /search buses/i }));
    expect(push).not.toHaveBeenCalled();
    expect(await screen.findByText(/must differ/i)).toBeInTheDocument();
  });

  it("refuses a past travel date", async () => {
    const user = userEvent.setup();
    render(
      <SearchForm
        variant="inline"
        defaults={{ from: delhi, to: jaipur, date: "2001-01-01" }}
      />
    );
    await user.click(screen.getByRole("button", { name: /search buses/i }));
    expect(push).not.toHaveBeenCalled();
    expect(await screen.findByText(/cannot be in the past/i)).toBeInTheDocument();
  });

  it("requires both cities", async () => {
    const user = userEvent.setup();
    render(<SearchForm variant="inline" />);
    await user.click(screen.getByRole("button", { name: /search buses/i }));
    expect(push).not.toHaveBeenCalled();
    expect(await screen.findAllByText(/pick a (departure|destination) city/i)).toHaveLength(2);
  });

  it("swaps cities without losing values", async () => {
    const user = userEvent.setup();
    render(
      <SearchForm
        variant="inline"
        defaults={{ from: delhi, to: jaipur, date: "2099-01-01" }}
      />
    );
    await user.click(screen.getByRole("button", { name: /swap departure and destination/i }));
    await user.click(screen.getByRole("button", { name: /search buses/i }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    const url = push.mock.calls[0]![0] as string;
    expect(url).toContain("from=jaipur");
    expect(url).toContain("to=delhi");
  });
});
