import { HelpTip } from "@/components/help-tip";
import type { ProviderHealth } from "@/lib/types";

const states: Record<ProviderHealth["state"], { name: string; dot: string }> = {
  closed: { name: "Working", dot: "bg-green-600" },
  open: { name: "Paused", dot: "bg-brand pulse" },
  half_open: { name: "Testing", dot: "bg-amber-500" },
  cooling_down: { name: "Busy", dot: "bg-amber-500" },
};

export function Providers({ providers }: { providers: ProviderHealth[] }) {
  return (
    <section className="card overflow-x-auto">
      <h2 className="mb-3 font-semibold">AI models<HelpTip topic="providers" label="AI models" /></h2>
      <table className="table stacked">
        <thead>
          <tr>
            <th>Model</th>
            <th>Provider</th>
            <th>State<HelpTip topic="providerState" label="State" /></th>
            <th>First word<HelpTip topic="firstToken" label="First word" /></th>
            <th>Price in / out<HelpTip topic="modelPrice" label="Price" /></th>
          </tr>
        </thead>
        <tbody>
          {providers.map(({ model, provider, state, first_token_ms, usd_per_million: price }) => (
            <tr key={model}>
              <td data-label="Model" className="font-medium">{model}</td>
              <td data-label="Provider" className="capitalize">{provider}</td>
              <td data-label="State"><span><span className={`mr-2 inline-block size-2 rounded-full ${states[state].dot}`} />{states[state].name}</span></td>
              <td data-label="First word">{(first_token_ms / 1000).toFixed(1)} s</td>
              <td data-label="Price in / out">${price.input.toFixed(2)} / ${price.output.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
