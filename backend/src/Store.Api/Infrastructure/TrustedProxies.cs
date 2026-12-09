using System.Net;
using System.Net.Sockets;

namespace Store.Api.Infrastructure;

/// <summary>
/// Decides which direct peers may set X-Forwarded-*. Trust is limited to the named proxy containers
/// (ForwardedHeaders:TrustedProxyHosts, resolved through DNS and cached) plus explicit
/// ForwardedHeaders:KnownNetworks CIDRs. The container network as a whole is never trusted.
/// </summary>
public sealed class TrustedProxies(IConfiguration configuration)
{
    private static readonly TimeSpan Ttl = TimeSpan.FromSeconds(60);
    private readonly string[] _hosts = (configuration.GetSection("ForwardedHeaders:TrustedProxyHosts").Get<string[]>() ?? [])
        .Where(h => !string.IsNullOrWhiteSpace(h)).Select(h => h.Trim()).ToArray();
    private readonly IPNetwork[] _networks = (configuration.GetSection("ForwardedHeaders:KnownNetworks").Get<string[]>() ?? [])
        .Where(n => !string.IsNullOrWhiteSpace(n)).Select(n => IPNetwork.Parse(n.Trim())).ToArray();
    private readonly object _gate = new();
    private HashSet<IPAddress> _resolved = [];
    private DateTime _resolvedAt = DateTime.MinValue;

    public bool IsTrusted(IPAddress? peer)
    {
        if (peer is null)
        {
            return false;
        }

        peer = Normalize(peer);
        if (_networks.Any(n => n.Contains(peer)))
        {
            return true;
        }

        if (_hosts.Length == 0)
        {
            return false;
        }

        if (Snapshot(forceRefresh: false).Contains(peer))
        {
            return true;
        }

        // A proxy container may have been recreated with a new address: refresh once on a miss.
        return Snapshot(forceRefresh: true).Contains(peer);
    }

    private HashSet<IPAddress> Snapshot(bool forceRefresh)
    {
        lock (_gate)
        {
            var age = DateTime.UtcNow - _resolvedAt;
            if (age < Ttl && !(forceRefresh && age > TimeSpan.FromSeconds(5)))
            {
                return _resolved;
            }

            var next = new HashSet<IPAddress>();
            foreach (var host in _hosts)
            {
                try
                {
                    foreach (var address in Dns.GetHostAddresses(host))
                    {
                        next.Add(Normalize(address));
                    }
                }
                catch (Exception e) when (e is SocketException or ArgumentException)
                {
                    // Unresolvable proxy name: trust nothing for it.
                }
            }

            _resolved = next;
            _resolvedAt = DateTime.UtcNow;
            return _resolved;
        }
    }

    private static IPAddress Normalize(IPAddress a) => a.IsIPv4MappedToIPv6 ? a.MapToIPv4() : a;
}
