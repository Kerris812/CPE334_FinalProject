import copy
import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('edge', ROOT / 'scripts/verify-registration-edge.py')
edge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(edge)


class RegistrationEdgeTest(unittest.TestCase):
    def setUp(self):
        self.backend = {'name': 'queue-registration-edge', 'loadBalancingScheme': 'EXTERNAL_MANAGED',
                        'customRequestHeaders': ['X-Queue-Client-IP:{client_ip_address}', 'X-Queue-Ingress-Token:' + 'a' * 64],
                        'backends': [{'group': 'regions/asia-southeast1/networkEndpointGroups/queue-registration-neg'}]}
        self.neg = {'name': 'queue-registration-neg', 'networkEndpointType': 'SERVERLESS', 'cloudRun': {'service': 'restaurant-api'}}
        self.url_map = {'defaultService': 'backendServices/queue-web-edge',
                        'hostRules': [{'hosts': ['queue.example.test'], 'pathMatcher': 'queue'}],
                        'pathMatchers': [{'name': 'queue', 'defaultService': 'backendServices/queue-web-edge',
                                          'pathRules': [{'paths': ['/api/v1/auth/register', '/api/v1/auth/register/'],
                                                         'service': 'backendServices/queue-registration-edge'}]}]}

    def verify(self):
        edge.verify(self.backend, self.url_map, self.neg, 'https://queue.example.test')

    def test_valid_registration_only_edge(self):
        self.verify()

    def test_missing_forged_or_duplicate_identity_configuration(self):
        for headers in [[], ['X-Queue-Client-IP:{http_request_header.x-forwarded-for}'],
                        ['X-Queue-Client-IP:{client_ip_address}', 'X-Queue-Ingress-Token:public'],
                        self.backend['customRequestHeaders'] + ['x-queue-client-ip:192.0.2.1']]:
            with self.subTest(headers_present=bool(headers)):
                candidate = copy.deepcopy(self.backend)
                candidate['customRequestHeaders'] = headers
                with self.assertRaises(AssertionError):
                    edge.verify(candidate, self.url_map, self.neg, 'https://queue.example.test')

    def test_public_frontend_cannot_be_the_registration_backend(self):
        self.neg['cloudRun']['service'] = 'restaurant-web'
        with self.assertRaises(AssertionError):
            self.verify()

    def test_nginx_registration_route_is_rejected(self):
        self.url_map['pathMatchers'][0]['pathRules'][0]['service'] = 'backendServices/queue-web-edge'
        with self.assertRaises(AssertionError):
            self.verify()

    def test_invalid_origins_and_cache_are_rejected(self):
        for origin in ['http://queue.example.test', 'https://queue.example.test/', 'https://queue.example.test/path', 'https://user@queue.example.test', 'https://QUEUE.example.test', 'https://queue.example.test:443']:
            with self.assertRaises(AssertionError):
                edge.verify(self.backend, self.url_map, self.neg, origin)
        self.backend['enableCDN'] = True
        with self.assertRaises(AssertionError):
            self.verify()

    def test_nginx_strips_both_untrusted_edge_headers(self):
        template = (ROOT / 'client/nginx.cloudrun.conf.template').read_text()
        for name in ['X-Queue-Client-IP', 'X-Queue-Ingress-Token']:
            self.assertIn(f'proxy_set_header {name} "";', template)

    def test_response_header_leaks_and_unreviewed_logging_are_rejected(self):
        for response in ['X-Queue-Ingress-Token:public', 'X-Debug:' + 'a' * 64]:
            self.backend['customResponseHeaders'] = [response]
            with self.assertRaises(AssertionError):
                self.verify()
        self.backend.pop('customResponseHeaders')
        self.backend['logConfig'] = {'enable': True}
        with self.assertRaises(AssertionError):
            self.verify()


if __name__ == '__main__':
    unittest.main()
