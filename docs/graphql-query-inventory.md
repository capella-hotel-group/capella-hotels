# GraphQL Query Inventory

This inventory covers persisted GraphQL query endpoints referenced by source code in `src/`. Generated files and test fixtures are excluded.

## Summary

- **6 distinct persisted queries are used by blocks.**
- They are referenced by **8 blocks**; `culturist-carousel` and `culturist-card` share `TabList`, while `newsletter-form` and `text-with-cta` share `ListCF`.
- **6 distinct persisted queries** are referenced in total across the source inventory.

## Queries used by blocks

The host portion is supplied by the site's environment configuration. The URL shown is the persisted-query path; each request appends `;path=<content-fragment-path>`.

| Block title                            | GraphQL URL                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------ |
| `filters-grid`                         | `/graphql/execute.json/capella-hotels/Filter-grid-card;path=<content-fragment-path>`       |
| `experience-events-grid`               | `/graphql/execute.json/capella-hotels/Experience-events-grid;path=<content-fragment-path>` |
| `room-listing`                         | `/graphql/execute.json/capella-hotels/PageListing;path=<folder-path>`                      |
| `booking-search`                       | `/graphql/execute.json/capella-hotels/Booking-locations;path=<content-fragment-path>`      |
| `culturist-carousel`, `culturist-card` | `/graphql/execute.json/capella-hotels/TabList;path=<content-fragment-path>`                |
| `newsletter-form`, `text-with-cta`     | `/graphql/execute.json/capella-hotels/ListCF;path=<content-fragment-path>`                 |

## GraphQL query bodies

### `ListCF`

```graphql
query GetListing($path: ID!) {
  listingModelList(filter: { _path: { _expressions: [{ value: $path, _operator: EQUALS }] } }) {
    items {
      listItems
    }
  }
}
```

### `Filter-grid-card`

```graphql
query CardDetailsList($path: ID!) {
  filterGridCardDetailsList(filter: { _path: { _expressions: [{ value: $path, _operator: STARTS_WITH }] } }) {
    items {
      _path
      cardLocationTag
      cardHeadline
      cardBackgroundPhoto {
        ... on ImageRef {
          _path
          _publishUrl
        }
      }
      cardBackgroundPhotoAltText
      CardBackgroundPhotoDarkImageOverlay
      associatedFilterTags
      cardClickActionBehavior
      directDestinationUrlType
      directDestinationUrl {
        ... on PageRef {
          _path
          _publishUrl
        }
      }
      directDestinationExternalUrl
      openInNewTab
      modalDetails {
        modalDescription {
          html
        }
        modalImageAspectRatioVariant
        modalFeatureImageAsset {
          ... on ImageRef {
            _path
            _publishUrl
          }
        }
        modalFeatureImageAssetAltText
        modalFeatureImageDarkImageOverlay
        carouselImages {
          ... on ImageRef {
            _path
            _publishUrl
          }
        }
        carouselImagesAltText
        modalCtaUrlType
        modalCtaLabel
        modalCtaUrlInternal {
          ... on PageRef {
            _path
            _publishUrl
          }
        }
        modalCtaUrlExternal
        openInNewTab
      }
    }
  }
}
```

### `TabList`

```graphql
query GetTabDetails($path: String!) {
  culturistTabDetailsByPath(_path: $path) {
    item {
      image {
        ... on ImageRef {
          _path
        }
      }
      imageAltText
      name
      quote {
        html
      }
      description {
        html
      }
      signatureImage {
        ... on ImageRef {
          _path
        }
      }
      signatureAltText
      ctaLabel
      ctaLink {
        __typename
        ... on PageRef {
          _path
        }
        ... on ImageRef {
          _path
        }
      }
      ctaExternalLink
      ctaOpenInNewTab
      cardContentReference {
        ... on CardDetailsModel {
          _path
          title
          eyebrowLocation
          description {
            plaintext
          }
          image {
            ... on ImageRef {
              _path
            }
          }
          imagealt
          cardLink {
            __typename
            ... on PageRef {
              _path
            }
            ... on ImageRef {
              _path
            }
          }
          cardExternalLink
          openInNewTab
          openAsPopup
        }
      }
    }
  }
}
```

### `Experience-events-grid`

```graphql
query CardDetailsList($path: ID!) {
  filterGridCardDetailsList(filter: { _path: { _expressions: [{ value: $path, _operator: STARTS_WITH }] } }) {
    items {
      _path
      cardLocationTag
      cardHeadline
      cardBackgroundPhoto {
        ... on ImageRef {
          _path
          _publishUrl
        }
      }
      cardBackgroundPhotoAltText
      CardBackgroundPhotoDarkImageOverlay
      associatedFilterTags
      schedulefrequencyLabel
      durationType
      pricingType
      pushToTop
      scheduleType
      availabilityStartDate
      availabilityEndDate
      weekdays
      weekOfMonth
      scheduleTimeZone
      cardClickActionBehavior
      modalDetails {
        modalDescription {
          html
        }
        modalImageAspectRatioVariant
        modalFeatureImageAsset {
          ... on ImageRef {
            _path
            _publishUrl
          }
        }
        modalFeatureImageAssetAltText
        modalFeatureImageDarkImageOverlay
        carouselImages {
          ... on ImageRef {
            _path
            _publishUrl
          }
        }
        carouselImagesAltText
        modalCtaUrlType
        modalCtaLabel
        modalCtaUrlInternal {
          ... on PageRef {
            _path
            _publishUrl
          }
        }
        modalCtaUrlExternal
        openInNewTab
      }
      directDestinationUrlType
      directDestinationUrl {
        ... on PageRef {
          _path
          _publishUrl
        }
      }
      directDestinationExternalUrl
      openInNewTab
    }
  }
}
```

### `Booking-locations`

```graphql
query ($path: String!) {
  bookingLocationsByPath(_path: $path) {
    item {
      locations {
        ... on HotelBookingConfigurationModel {
          hotelName
          hotelId
        }
      }
    }
  }
}
```

### `PageListing`

```graphql
query CardDetailsList($path: ID!) {
  listContentList(filter: { _path: { _expressions: [{ value: $path, _operator: STARTS_WITH }] } }) {
    items {
      _path
      category
      title
      description {
        plaintext
      }
      carouselImages {
        ... on ImageRef {
          _path
          _publishUrl
        }
      }
      carouselImageAltText
      reviewLinkType
      reviewLinkUrl
      specifications
      availabilityctalabel
      availabilityCtaInternalLink {
        ... on PageRef {
          _path
          _publishUrl
        }
      }
      availabilityCtaExternalLink
      availabilityCtaOpenInNewTab
      detailsCtaLabel
      detailsCtaInternalLink {
        ... on PageRef {
          _path
          _publishUrl
        }
      }
      detailsCtaExternalLink
      detailsCtaOpenInNewTab
    }
  }
}
```
